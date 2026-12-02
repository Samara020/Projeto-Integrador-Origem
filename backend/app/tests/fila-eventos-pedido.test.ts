import { readFileSync } from "fs";
import path from "path";
import request from "supertest";
import { criarApp } from "../src/index";
import prisma from "../src/lib/prisma";
import { dividirComandos } from "../src/lib/setup-db";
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

    // Consulta HTTP na aplicacao: sem token retorna 401
    await request(app).get("/notificacoes").expect(401);
    await request(app).get(`/pedidos/${pedidoId}/notificacoes`).expect(401);

    // Comprador consulta em /notificacoes, /pedidos/notificacoes e /pedidos/:id/notificacoes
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

    const resCompradorPrefixo = await request(app)
      .get("/pedidos/notificacoes")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(resCompradorPrefixo.body.notificacoes).toHaveLength(1);

    // Artesao consulta notificacoes do pedido (incluindo alias /api) e ve apenas sua notificacao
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

    const resArtesaoApi = await request(app)
      .get(`/api/pedidos/${pedidoId}/notificacoes`)
      .set("Authorization", `Bearer ${tokenArtesao}`)
      .expect(200);
    expect(resArtesaoApi.body.notificacoes).toHaveLength(1);

    // Terceiro sem vinculo recebe 403 Forbidden em GET /pedidos/:id/notificacoes
    const tokenTerceiro = gerarToken(terceiro.id, "COMPRADOR");
    await request(app)
      .get(`/pedidos/${pedidoId}/notificacoes`)
      .set("Authorization", `Bearer ${tokenTerceiro}`)
      .expect(403);

    // Pedido inexistente recebe 404 Not Found
    await request(app)
      .get("/pedidos/999999/notificacoes")
      .set("Authorization", `Bearer ${token}`)
      .expect(404);
  });

  test("checkout funciona com worker desligado sem aguardar notificacoes e preserva reserva de estoque", async () => {
    const { produto, token } = await criarCenarioCheckout(5, 2);

    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);

    // Sem nenhum worker rodando, o checkout ja concluiu e reservou estoque
    const estoque = await prisma.estoque.findUnique({ where: { produtoId: produto.id } });
    expect(estoque!.quantidadeDisponivel).toBe(3);

    // Evento permanece duravel na fila e nenhuma notificacao foi criada ainda
    const evento = await filaEventoPedidoRepository.buscarPorEventoId(
      gerarEventoIdPedidoCriado(pedidoId)
    );
    expect(evento!.status).toBe("PENDENTE");
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(0);

    // Quando o worker liga depois, consome o evento pendente
    const resumo = await executarCicloProcessamento({ workerId: "worker-posterior" });
    expect(resumo.concluidos).toBe(1);
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(2);
  });

  test("pedido multiloja consolida itens por artesao e isola leitura por destinatario", async () => {
    const comprador = await criarUsuarioComprador();
    const artesaoA = await criarUsuarioArtesao();
    const artesaoB = await criarUsuarioArtesao();
    const categoria = await criarCategoria();
    const lojaA = await criarLoja(artesaoA.id, "Atelie Agreste");
    const lojaB = await criarLoja(artesaoB.id, "Atelie Sertao");
    const produtoA1 = await criarProduto(categoria.id, lojaA.id, { nome: "Prato A1", estoque: 5, preco: 50 });
    const produtoA2 = await criarProduto(categoria.id, lojaA.id, { nome: "Vaso A2", estoque: 5, preco: 70 });
    const produtoB1 = await criarProduto(categoria.id, lojaB.id, { nome: "Escultura B1", estoque: 5, preco: 90 });

    await prisma.carrinho.create({
      data: {
        usuarioId: comprador.id,
        status: "ATIVO",
        dataCriacao: new Date(),
        itens: {
          create: [
            { numeroItem: 1, produtoId: produtoA1.id, quantidade: 1, precoUnitario: 50 },
            { numeroItem: 2, produtoId: produtoA2.id, quantidade: 1, precoUnitario: 70 },
            { numeroItem: 3, produtoId: produtoB1.id, quantidade: 1, precoUnitario: 90 },
          ],
        },
      },
    });

    const tokenComprador = gerarToken(comprador.id, "COMPRADOR");
    const resposta = await realizarCheckoutReal(tokenComprador).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);

    const ciclo = await executarCicloProcessamento({ workerId: "worker-multiloja" });
    expect(ciclo.concluidos).toBe(1);

    // 1 notificacao para comprador + 1 consolidada para artesaoA + 1 para artesaoB
    const notificacoes = await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId);
    expect(notificacoes).toHaveLength(3);

    const resA = await request(app)
      .get(`/pedidos/${pedidoId}/notificacoes`)
      .set("Authorization", `Bearer ${gerarToken(artesaoA.id, "ARTESAO")}`)
      .expect(200);
    expect(resA.body.notificacoes).toHaveLength(1);
    expect(resA.body.notificacoes[0].mensagem).toContain("Prato A1");
    expect(resA.body.notificacoes[0].mensagem).toContain("Vaso A2");
    expect(resA.body.notificacoes[0].mensagem).not.toContain("Escultura B1");

    const resB = await request(app)
      .get(`/pedidos/${pedidoId}/notificacoes`)
      .set("Authorization", `Bearer ${gerarToken(artesaoB.id, "ARTESAO")}`)
      .expect(200);
    expect(resB.body.notificacoes).toHaveLength(1);
    expect(resB.body.notificacoes[0].mensagem).toContain("Escultura B1");
    expect(resB.body.notificacoes[0].mensagem).not.toContain("Prato A1");
  });

  test("registra erro de diagnostico sanitizado sem expor PII ou segredos", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    const ciclo = await executarCicloProcessamento({
      workerId: "worker-sanitizacao",
      backoffBaseMs: 0,
      antesDeEfetivar: async () => {
        throw new Error(
          "Erro em postgresql://origem_user:senhaUltraSecreta@db:5432/origem para cliente@teste.com CPF 123.456.789-01 Bearer tok_secreto_xyz"
        );
      },
    });

    expect(ciclo.reagendados).toBe(1);
    const evento = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(evento!.ultimoErro).not.toBeNull();
    expect(evento!.ultimoErro).not.toContain("senhaUltraSecreta");
    expect(evento!.ultimoErro).not.toContain("cliente@teste.com");
    expect(evento!.ultimoErro).not.toContain("123.456.789-01");
    expect(evento!.ultimoErro).not.toContain("tok_secreto_xyz");
    expect(evento!.ultimoErro).toContain("[URL_REDIGIDA]");
    expect(evento!.ultimoErro).toContain("[EMAIL_REDIGIDO]");
    expect(evento!.ultimoErro).toContain("[CPF_REDIGIDO]");
    expect(evento!.ultimoErro).toContain("[SEGREDO_REDIGIDO]");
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

  test("migracao 13_fila_eventos_pedido.sql faz upgrade de registros legados (smtp/log e ENVIADA), restabelece CHECKs e e reaplicavel", async () => {
    const { comprador, artesao, token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    // Simula tabela notificacao_pedido no formato legado (anterior ao upgrade para IN_APP/DISPONIVEL)
    await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS notificacao_pedido`);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE notificacao_pedido (
        id_notificacao INTEGER GENERATED BY DEFAULT AS IDENTITY,
        evento_id VARCHAR(120) NOT NULL,
        fk_pedido_id_pedidos INTEGER NOT NULL,
        destinatario_tipo VARCHAR(20) NOT NULL,
        destinatario_email VARCHAR(254) NOT NULL,
        canal VARCHAR(20) NOT NULL,
        assunto VARCHAR(200) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'ENVIADA',
        enviada_em TIMESTAMP NOT NULL DEFAULT NOW(),
        CONSTRAINT pk_notificacao_pedido PRIMARY KEY (id_notificacao),
        CONSTRAINT uq_notificacao_pedido_evento_destinatario
          UNIQUE (evento_id, destinatario_tipo, destinatario_email),
        CONSTRAINT fk_notificacao_pedido_pedido
          FOREIGN KEY (fk_pedido_id_pedidos)
          REFERENCES pedido (id_pedidos),
        CONSTRAINT ck_notificacao_pedido_destinatario_tipo
          CHECK (destinatario_tipo IN ('COMPRADOR', 'ARTESAO')),
        CONSTRAINT ck_notificacao_pedido_canal
          CHECK (canal IN ('smtp', 'log')),
        CONSTRAINT ck_notificacao_pedido_status
          CHECK (status IN ('ENVIADA'))
      )
    `);

    // Insere registros legados validos sob os CHECKs antigos (smtp + log, status ENVIADA)
    await prisma.$executeRaw`
      INSERT INTO notificacao_pedido (
        evento_id, fk_pedido_id_pedidos, destinatario_tipo, destinatario_email, canal, assunto, status
      )
      VALUES
        (${eventoId}, ${pedidoId}, 'COMPRADOR', ${comprador.email}, 'smtp', 'Assunto legado comprador', 'ENVIADA'),
        (${eventoId}, ${pedidoId}, 'ARTESAO', ${artesao.email}, 'log', 'Assunto legado artesao', 'ENVIADA')
    `;

    const caminhoMigracao = path.resolve(
      __dirname,
      "../../../database/sql/13_fila_eventos_pedido.sql"
    );
    const sqlMigracao = readFileSync(caminhoMigracao, "utf8").replace(/^\uFEFF/, "");
    const comandos = dividirComandos(sqlMigracao);

    // Aplica a migracao sobre o estado legado
    for (const comando of comandos) {
      await prisma.$executeRawUnsafe(comando);
    }

    // Registros legados preservados e migrados para a politica nova
    const migradas = await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId);
    expect(migradas).toHaveLength(2);
    expect(migradas.every((n) => n.canal === "IN_APP" && n.status === "DISPONIVEL")).toBe(true);
    expect(migradas.map((n) => n.usuarioId).sort((a, b) => a - b)).toEqual(
      [comprador.id, artesao.id].sort((a, b) => a - b)
    );
    expect(migradas.map((n) => n.assunto).sort()).toEqual([
      "Assunto legado artesao",
      "Assunto legado comprador",
    ]);

    // Novos CHECKs restabelecidos: rejeitam valores legados 'smtp' e 'ENVIADA'
    await expect(
      prisma.$executeRaw`
        INSERT INTO notificacao_pedido (
          evento_id, fk_pedido_id_pedidos, fk_usuario_id_usuario, destinatario_tipo, destinatario_email, canal, assunto, status
        )
        VALUES (${`${eventoId}:check-canal`}, ${pedidoId}, ${comprador.id}, 'COMPRADOR', ${comprador.email}, 'smtp', 'Invalido', 'DISPONIVEL')
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "23514", message: expect.stringContaining("ck_notificacao_pedido_canal") },
    });

    await expect(
      prisma.$executeRaw`
        INSERT INTO notificacao_pedido (
          evento_id, fk_pedido_id_pedidos, fk_usuario_id_usuario, destinatario_tipo, destinatario_email, canal, assunto, status
        )
        VALUES (${`${eventoId}:check-status`}, ${pedidoId}, ${comprador.id}, 'COMPRADOR', ${comprador.email}, 'IN_APP', 'Invalido', 'ENVIADA')
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "23514", message: expect.stringContaining("ck_notificacao_pedido_status") },
    });

    // Reaplicacao idempotente da migracao nao gera erro e preserva os dados
    for (const comando of comandos) {
      await prisma.$executeRawUnsafe(comando);
    }
    expect(
      await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)
    ).toHaveLength(2);
  });
});
