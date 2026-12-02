import request from "supertest";
import { criarApp } from "../src/index";
import prisma from "../src/lib/prisma";
import { filaEventoPedidoRepository } from "../src/repositories/fila-evento-pedido.repository";
import {
  construirEventoPedidoCriado,
  gerarEventoIdPedidoCriado,
  TIPO_EVENTO_PEDIDO_CRIADO,
} from "../src/services/eventos-pedido.contract";
import {
  executarCicloProcessamento,
  processarEventoPedido,
  ResumoCicloProcessamento,
  WorkerFilaPedidos,
} from "../src/services/processador-eventos-pedido.service";
import {
  criarCarrinhoComItem,
  criarCategoria,
  criarLoja,
  criarProduto,
  criarUsuarioArtesao,
  criarUsuarioComprador,
  gerarToken,
  limparBanco,
} from "./helpers";

const app = criarApp();

async function criarCenarioCheckout(estoque = 5, quantidade = 2) {
  const comprador = await criarUsuarioComprador();
  const artesao = await criarUsuarioArtesao();
  const categoria = await criarCategoria();
  const loja = await criarLoja(artesao.id, "Atelie Barro Vivo");
  const produto = await criarProduto(categoria.id, loja.id, {
    nome: "Jarra de Barro",
    estoque,
    preco: 100,
  });
  await criarCarrinhoComItem(comprador.id, produto.id, quantidade);
  const token = gerarToken(comprador.id, "COMPRADOR");

  return { comprador, artesao, loja, produto, token };
}

function realizarCheckoutReal(token: string) {
  return request(app)
    .post("/pedidos/checkout")
    .set("Authorization", `Bearer ${token}`)
    .send({
      enderecoEntrega: {
        cep: "50000-000",
        rua: "Rua das Artes",
        numero: "42",
        cidade: "Recife",
      },
    });
}

describe("Fila duravel e processamento assincrono pos-pedido (card #20)", () => {
  beforeEach(limparBanco);
  afterAll(limparBanco);

  test("envia evento pedido.criado atomicamente junto com POST /pedidos/checkout", async () => {
    const { comprador, token } = await criarCenarioCheckout(5, 2);

    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);

    expect(resposta.body.status).toBe("AGUARDANDO_PAGAMENTO");
    expect(resposta.body.valorFrete).toBe(18);
    expect(resposta.body.valorTotal).toBe(218);

    const eventoId = gerarEventoIdPedidoCriado(pedidoId);
    const evento = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);

    expect(evento).not.toBeNull();
    expect(evento!.tipoEvento).toBe(TIPO_EVENTO_PEDIDO_CRIADO);
    expect(evento!.status).toBe("PENDENTE");
    expect(evento!.tentativas).toBe(0);
    expect(evento!.pedidoId).toBe(pedidoId);

    const payload = evento!.payload as Record<string, unknown>;
    expect(payload).toMatchObject({
      versao: 1,
      eventoId,
      tipoEvento: "pedido.criado",
      pedidoId,
      usuarioId: comprador.id,
      statusPedido: "AGUARDANDO_PAGAMENTO",
      valorFrete: 18,
      valorTotal: 218,
      quantidadeItens: 2,
    });
    expect(payload).not.toHaveProperty("cpf");
    expect(payload).not.toHaveProperty("email");
    expect(payload).not.toHaveProperty("logradouro");
  });

  test("preserva atomicidade: rollback de estoque insuficiente nao deixa evento orfao na fila", async () => {
    const { token } = await criarCenarioCheckout(2, 5);

    await realizarCheckoutReal(token).expect(409);

    const totalPedidos = await prisma.pedido.count();
    const [{ total: totalEventos }] = await prisma.$queryRaw<{ total: number }[]>`
      SELECT COUNT(*)::int AS total FROM fila_evento_pedido
    `;
    expect(totalPedidos).toBe(0);
    expect(totalEventos).toBe(0);
  });

  test("consome evento real, persiste notificacoes IN_APP atomicamente e expoe na aplicacao com isolamento de posse", async () => {
    const { comprador, artesao, token } = await criarCenarioCheckout(5, 2);
    const terceiro = await criarUsuarioComprador();
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    const resumo = await executarCicloProcessamento({
      workerId: "worker-consumo-1",
    });

    expect(resumo.reivindicados).toBe(1);
    expect(resumo.concluidos).toBe(1);
    expect(resumo.reagendados).toBe(0);
    expect(resumo.falharamDefinitivamente).toBe(0);

    const evento = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(evento!.status).toBe("CONCLUIDO");
    expect(evento!.tentativas).toBe(1);
    expect(evento!.processadoEm).not.toBeNull();
    expect(evento!.ultimoErro).toBeNull();
    expect(evento!.reservadoPor).toBeNull();
    expect(evento!.lockExpiraEm).toBeNull();
    expect(evento!.resultadoResumo).toContain("2 criada(s)");

    const notificacoes = await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId);
    expect(notificacoes).toHaveLength(2);
    expect(notificacoes.map((n) => n.destinatarioTipo).sort()).toEqual(["ARTESAO", "COMPRADOR"]);
    expect(notificacoes.every((n) => n.canal === "IN_APP" && n.status === "DISPONIVEL")).toBe(true);

    // Consulta HTTP na aplicacao: comprador ve apenas sua notificacao
    const resComprador = await request(app)
      .get("/notificacoes")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(resComprador.body.notificacoes).toHaveLength(1);
    expect(resComprador.body.notificacoes[0]).toMatchObject({
      eventoId,
      pedidoId: String(pedidoId),
      destinatarioTipo: "COMPRADOR",
      canal: "IN_APP",
      status: "DISPONIVEL",
      lida: false,
    });
    expect(resComprador.body.notificacoes[0].mensagem).toContain("Jarra de Barro");

    // Artesao consulta notificacoes do pedido e ve apenas sua notificacao
    const tokenArtesao = gerarToken(artesao.id, "ARTESAO");
    const resArtesao = await request(app)
      .get(`/pedidos/${pedidoId}/notificacoes`)
      .set("Authorization", `Bearer ${tokenArtesao}`)
      .expect(200);
    expect(resArtesao.body.notificacoes).toHaveLength(1);
    expect(resArtesao.body.notificacoes[0]).toMatchObject({
      eventoId,
      pedidoId: String(pedidoId),
      destinatarioTipo: "ARTESAO",
      canal: "IN_APP",
    });

    // Terceiro sem vinculo nao visualiza notificacoes do pedido
    const tokenTerceiro = gerarToken(terceiro.id, "COMPRADOR");
    const resTerceiro = await request(app)
      .get(`/pedidos/${pedidoId}/notificacoes`)
      .set("Authorization", `Bearer ${tokenTerceiro}`)
      .expect(200);
    expect(resTerceiro.body.notificacoes).toHaveLength(0);
  });

  test("queda na janela critica (apos INSERT e antes do commit) faz rollback integral e permite conclusao unica no retry", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    let tentativasNaJanela = 0;
    const cicloComQueda = await executarCicloProcessamento({
      workerId: "worker-janela-1",
      backoffBaseMs: 60_000,
      antesDeConfirmar: async (ctx) => {
        tentativasNaJanela += 1;
        // Dentro da transacao, os 2 INSERTs ja ocorreram antes da falha simulada
        expect(ctx.inseridas).toBe(2);
        throw new Error("Queda abrupta na janela critica antes do commit");
      },
    });

    expect(tentativasNaJanela).toBe(1);
    expect(cicloComQueda.reivindicados).toBe(1);
    expect(cicloComQueda.reagendados).toBe(1);
    expect(cicloComQueda.concluidos).toBe(0);

    // Rollback ACID garantiu 0 notificacoes parciais visiveis fora da transacao
    const notificacoesAposQueda = await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(
      pedidoId
    );
    expect(notificacoesAposQueda).toHaveLength(0);

    const eventoReagendado = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(eventoReagendado!.status).toBe("PENDENTE");
    expect(eventoReagendado!.tentativas).toBe(1);
    expect(eventoReagendado!.ultimoErro).toContain("Queda abrupta na janela critica");
    expect(eventoReagendado!.disponivelEm.getTime()).toBeGreaterThan(
      eventoReagendado!.atualizadoEm.getTime() + 5_000
    );

    // Antes do prazo do backoff, nenhum worker reivindica o evento
    const cicloAntesDoPrazo = await executarCicloProcessamento({
      workerId: "worker-janela-2",
    });
    expect(cicloAntesDoPrazo.reivindicados).toBe(0);

    // Apos vencimento do backoff, novo ciclo conclui exatamente uma vez
    await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET disponivel_em = NOW() - INTERVAL '1 second'
      WHERE evento_id = ${eventoId}
    `;

    const cicloRecuperado = await executarCicloProcessamento({
      workerId: "worker-janela-2",
    });

    expect(cicloRecuperado.reivindicados).toBe(1);
    expect(cicloRecuperado.concluidos).toBe(1);

    const eventoConcluido = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(eventoConcluido!.status).toBe("CONCLUIDO");
    expect(eventoConcluido!.tentativas).toBe(2);
    expect(eventoConcluido!.ultimoErro).toBeNull();
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(2);
  });

  test("worker com lease vencido na janela critica nao produz efeitos nem sobrescreve outro consumidor", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    // Subcaso 1: Worker A pausa antes da efetivacao; lease vence; Worker B recupera e conclui;
    // Worker A retoma e e barrado pelo fencing + lease vencido.
    const ciclosWorkerB: ResumoCicloProcessamento[] = [];
    const cicloWorkerA = await executarCicloProcessamento({
      workerId: "worker-lento-a",
      antesDeEfetivar: async () => {
        await prisma.$executeRaw`
          UPDATE fila_evento_pedido
          SET lock_expira_em = clock_timestamp()::timestamp - INTERVAL '5 seconds'
          WHERE evento_id = ${eventoId}
        `;
        ciclosWorkerB.push(
          await executarCicloProcessamento({
            workerId: "worker-recuperador-b",
          })
        );
      },
    });

    expect(ciclosWorkerB).toHaveLength(1);
    const [cicloWorkerB] = ciclosWorkerB;
    expect(cicloWorkerB.recuperadosParaPendente).toBe(1);
    expect(cicloWorkerB.reivindicados).toBe(1);
    expect(cicloWorkerB.concluidos).toBe(1);

    expect(cicloWorkerA.reivindicados).toBe(1);
    expect(cicloWorkerA.concluidos).toBe(0);
    expect(cicloWorkerA.fencingPerdido).toBe(1);

    const eventoFinal = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(eventoFinal!.status).toBe("CONCLUIDO");
    expect(eventoFinal!.tentativas).toBe(2);
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(2);
  });

  test("worker cujo lease expira durante a transacao sofre rollback e nao grava notificacao", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    // Lease curto de 100ms e pausa de 180ms dentro da transacao apos os INSERTs
    const cicloExpirado = await executarCicloProcessamento({
      workerId: "worker-lease-curto",
      leaseMs: 100,
      antesDeConfirmar: async (ctx) => {
        expect(ctx.inseridas).toBe(2);
        await new Promise((resolve) => setTimeout(resolve, 180));
      },
    });

    expect(cicloExpirado.reivindicados).toBe(1);
    expect(cicloExpirado.concluidos).toBe(0);
    expect(cicloExpirado.fencingPerdido).toBe(1);

    // Rollback por ErroFencingLease impediu qualquer efeito parcial de worker vencido
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(0);

    // Novo worker recupera o evento vencido e efetiva exatamente uma vez
    const cicloRecuperacao = await executarCicloProcessamento({
      workerId: "worker-recuperacao-limpa",
      leaseMs: 30_000,
    });

    expect(cicloRecuperacao.recuperadosParaPendente).toBe(1);
    expect(cicloRecuperacao.concluidos).toBe(1);

    const eventoFinal = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(eventoFinal!.status).toBe("CONCLUIDO");
    expect(eventoFinal!.tentativas).toBe(2);
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(2);
  });

  test("worker com lease ja vencido antes da transacao e barrado antes de inserir qualquer notificacao", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    const lote = await filaEventoPedidoRepository.reivindicarProximoLote({
      workerId: "worker-expirado-x",
      limite: 1,
      leaseMs: 1000,
    });
    expect(lote).toHaveLength(1);

    await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET lock_expira_em = clock_timestamp()::timestamp - INTERVAL '5 seconds'
      WHERE evento_id = ${eventoId}
    `;

    // Mesmo ainda constando como reservado_por = worker-expirado-x, o lease vencido barra qualquer escrita
    const tentativaVencida = await processarEventoPedido(lote[0], "worker-expirado-x");
    expect(tentativaVencida.confirmado).toBe(false);
    expect(tentativaVencida.inseridas).toBe(0);
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(0);
  });

  test("respeita limite de tentativas e marca erro definitivo como FALHOU", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET max_tentativas = 2
      WHERE evento_id = ${eventoId}
    `;

    const erroPersistente = async () => {
      throw new Error("Falha persistente simulada no processamento");
    };

    const tentativa1 = await executarCicloProcessamento({
      workerId: "worker-falha-1",
      backoffBaseMs: 0,
      antesDeEfetivar: erroPersistente,
    });
    expect(tentativa1.reagendados).toBe(1);

    await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET disponivel_em = NOW() - INTERVAL '1 second'
      WHERE evento_id = ${eventoId}
    `;

    const tentativa2 = await executarCicloProcessamento({
      workerId: "worker-falha-2",
      backoffBaseMs: 0,
      antesDeEfetivar: erroPersistente,
    });
    expect(tentativa2.falharamDefinitivamente).toBe(1);

    const eventoFalhou = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(eventoFalhou!.status).toBe("FALHOU");
    expect(eventoFalhou!.tentativas).toBe(2);
    expect(eventoFalhou!.falhouEm).not.toBeNull();
    expect(eventoFalhou!.ultimoErro).toContain("Falha persistente simulada");

    // Novas rodadas nao reprocessam evento em estado terminal FALHOU
    const tentativa3 = await executarCicloProcessamento({
      workerId: "worker-falha-3",
      antesDeEfetivar: erroPersistente,
    });
    expect(tentativa3.reivindicados).toBe(0);
  });

  test("garante concorrencia segura entre multiplos workers com FOR UPDATE SKIP LOCKED", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);

    const atrasoControlado = async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    };

    const resultados = await Promise.all([
      executarCicloProcessamento({ workerId: "worker-c1", antesDeEfetivar: atrasoControlado }),
      executarCicloProcessamento({ workerId: "worker-c2", antesDeEfetivar: atrasoControlado }),
      executarCicloProcessamento({ workerId: "worker-c3", antesDeEfetivar: atrasoControlado }),
    ]);

    const totalReivindicados = resultados.reduce((soma, r) => soma + r.reivindicados, 0);
    const totalConcluidos = resultados.reduce((soma, r) => soma + r.concluidos, 0);

    expect(totalReivindicados).toBe(1);
    expect(totalConcluidos).toBe(1);
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(2);
  });

  test("idempotencia protege contra duplicata na publicacao e reentrega no consumo", async () => {
    const { comprador, token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    // 1) Duplicata na publicacao: tentar enfileirar o mesmo evento nao duplica linha
    const eventoDuplicado = construirEventoPedidoCriado({
      pedidoId,
      usuarioId: comprador.id,
      statusPedido: "AGUARDANDO_PAGAMENTO",
      valorFrete: 18,
      valorTotal: 118,
      quantidadeItens: 1,
      criadoEm: new Date(),
    });
    const resultadoDuplicado = await filaEventoPedidoRepository.enfileirarEvento(eventoDuplicado);
    expect(resultadoDuplicado.duplicado).toBe(true);
    expect(await filaEventoPedidoRepository.listarPorPedidoId(pedidoId)).toHaveLength(1);

    // 2) Primeiro consumo cria as 2 notificacoes IN_APP normalmente
    const primeiroCiclo = await executarCicloProcessamento({
      workerId: "worker-idem-1",
    });
    expect(primeiroCiclo.concluidos).toBe(1);
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(2);

    // 3) Reentrega/replay forcado do evento nao duplica registros em notificacao_pedido
    await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET status = 'PENDENTE', disponivel_em = NOW(), processado_em = NULL
      WHERE evento_id = ${eventoId}
    `;

    const segundoCiclo = await executarCicloProcessamento({
      workerId: "worker-idem-2",
    });
    expect(segundoCiclo.concluidos).toBe(1);

    const eventoReprocessado = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(eventoReprocessado!.status).toBe("CONCLUIDO");
    expect(eventoReprocessado!.resultadoResumo).toContain("0 criada(s), 2 reaproveitada(s)");
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(2);
  });

  test("WorkerFilaPedidos inicia, processa eventos e encerra graciosamente", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    const worker = new WorkerFilaPedidos({
      workerId: "worker-loop-teste",
      intervaloMs: 5000,
    });

    expect(worker.obterWorkerId()).toBe("worker-loop-teste");
    worker.iniciar();
    expect(worker.estaAtivo()).toBe(true);

    await worker.executarAgora();
    await worker.parar();

    expect(worker.estaAtivo()).toBe(false);
    const evento = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(evento!.status).toBe("CONCLUIDO");
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(2);
  });
});
