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
  EnviadorEmailFn,
  executarCicloProcessamento,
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

async function realizarCheckoutReal(token: string) {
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

  test("consome evento de pedido real, registra notificacoes e marca como CONCLUIDO", async () => {
    const { comprador, artesao, token } = await criarCenarioCheckout(5, 2);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    const enviados: { para: string; assunto: string; texto: string }[] = [];
    const enviarEmailMock: EnviadorEmailFn = async (mensagem) => {
      enviados.push(mensagem);
      return { enviado: true, canal: "log" };
    };

    const resumo = await executarCicloProcessamento({
      workerId: "worker-consumo-1",
      enviarEmailFn: enviarEmailMock,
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
    expect(evento!.resultadoResumo).toContain("2 enviada(s)");

    expect(enviados).toHaveLength(2);
    expect(enviados.map((m) => m.para).sort()).toEqual([comprador.email, artesao.email].sort());

    const notificacoes = await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId);
    expect(notificacoes).toHaveLength(2);
    expect(notificacoes.map((n) => n.destinatarioTipo).sort()).toEqual(["ARTESAO", "COMPRADOR"]);
  });

  test("falha transitoria registra erro, reagenda com backoff e conclui na tentativa seguinte", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    let chamadas = 0;
    const enviarEmailInstavel: EnviadorEmailFn = async () => {
      chamadas += 1;
      if (chamadas === 1) {
        throw new Error("SMTP temporariamente indisponivel");
      }
      return { enviado: true, canal: "smtp" };
    };

    const ciclo1 = await executarCicloProcessamento({
      workerId: "worker-retry-1",
      backoffBaseMs: 60_000,
      enviarEmailFn: enviarEmailInstavel,
    });

    expect(ciclo1.reivindicados).toBe(1);
    expect(ciclo1.reagendados).toBe(1);
    expect(ciclo1.concluidos).toBe(0);

    const aposFalha = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(aposFalha!.status).toBe("PENDENTE");
    expect(aposFalha!.tentativas).toBe(1);
    expect(aposFalha!.ultimoErro).toContain("SMTP temporariamente indisponivel");
    expect(aposFalha!.disponivelEm.getTime()).toBeGreaterThan(Date.now() + 5_000);

    // Antes do vencimento do backoff o worker nao reivindica o evento
    const cicloAntesDoPrazo = await executarCicloProcessamento({
      workerId: "worker-retry-2",
      enviarEmailFn: enviarEmailInstavel,
    });
    expect(cicloAntesDoPrazo.reivindicados).toBe(0);

    // Simula passagem do tempo do backoff para liberar nova tentativa
    await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET disponivel_em = NOW() - INTERVAL '1 second'
      WHERE evento_id = ${eventoId}
    `;

    const ciclo2 = await executarCicloProcessamento({
      workerId: "worker-retry-2",
      enviarEmailFn: enviarEmailInstavel,
    });

    expect(ciclo2.reivindicados).toBe(1);
    expect(ciclo2.concluidos).toBe(1);

    const aposSucesso = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(aposSucesso!.status).toBe("CONCLUIDO");
    expect(aposSucesso!.tentativas).toBe(2);
    expect(aposSucesso!.ultimoErro).toBeNull();
    expect(aposSucesso!.processadoEm).not.toBeNull();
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

    const enviarComErroPersistente: EnviadorEmailFn = async () => {
      throw new Error("Falha permanente de autenticacao SMTP");
    };

    const tentativa1 = await executarCicloProcessamento({
      workerId: "worker-falha-1",
      backoffBaseMs: 0,
      enviarEmailFn: enviarComErroPersistente,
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
      enviarEmailFn: enviarComErroPersistente,
    });
    expect(tentativa2.falharamDefinitivamente).toBe(1);

    const eventoFalhou = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(eventoFalhou!.status).toBe("FALHOU");
    expect(eventoFalhou!.tentativas).toBe(2);
    expect(eventoFalhou!.falhouEm).not.toBeNull();
    expect(eventoFalhou!.ultimoErro).toContain("Falha permanente de autenticacao SMTP");

    // Novas rodadas nao reprocessam evento em estado terminal FALHOU
    const tentativa3 = await executarCicloProcessamento({
      workerId: "worker-falha-3",
      enviarEmailFn: enviarComErroPersistente,
    });
    expect(tentativa3.reivindicados).toBe(0);
  });

  test("recupera evento preso em PROCESSANDO apos queda/reinicio do worker e aplica fencing token", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    // Worker A reivindica o evento e simula queda abrupta antes de concluir
    const loteWorkerA = await filaEventoPedidoRepository.reivindicarProximoLote({
      workerId: "worker-queda-a",
      limite: 1,
      leaseMs: 1000,
    });
    expect(loteWorkerA).toHaveLength(1);
    expect(loteWorkerA[0].status).toBe("PROCESSANDO");
    expect(loteWorkerA[0].reservadoPor).toBe("worker-queda-a");

    // Simula expiracao do lease enquanto Worker A estava fora do ar
    await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET lock_expira_em = NOW() - INTERVAL '5 seconds'
      WHERE evento_id = ${eventoId}
    `;

    const enviarEmailMock: EnviadorEmailFn = async () => ({ enviado: true, canal: "log" });

    // Worker B sobe apos reinicio, recupera o lock expirado e conclui o evento
    const cicloWorkerB = await executarCicloProcessamento({
      workerId: "worker-reinicio-b",
      enviarEmailFn: enviarEmailMock,
    });

    expect(cicloWorkerB.recuperadosParaPendente).toBe(1);
    expect(cicloWorkerB.reivindicados).toBe(1);
    expect(cicloWorkerB.concluidos).toBe(1);

    const eventoFinal = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(eventoFinal!.status).toBe("CONCLUIDO");
    expect(eventoFinal!.tentativas).toBe(2);

    // Se o Worker A antigo acordar e tentar concluir, o fencing token rejeita
    const workerAZumbiConcluiu = await filaEventoPedidoRepository.marcarConcluido({
      id: loteWorkerA[0].id,
      workerId: "worker-queda-a",
      resultadoResumo: "sobrescrita indevida",
    });
    expect(workerAZumbiConcluiu).toBe(false);
  });

  test("garante concorrencia segura entre multiplos workers com FOR UPDATE SKIP LOCKED", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    await realizarCheckoutReal(token).expect(201);

    let emailsEnviados = 0;
    const enviarEmailLento: EnviadorEmailFn = async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      emailsEnviados += 1;
      return { enviado: true, canal: "log" };
    };

    const resultados = await Promise.all([
      executarCicloProcessamento({ workerId: "worker-c1", enviarEmailFn: enviarEmailLento }),
      executarCicloProcessamento({ workerId: "worker-c2", enviarEmailFn: enviarEmailLento }),
      executarCicloProcessamento({ workerId: "worker-c3", enviarEmailFn: enviarEmailLento }),
    ]);

    const totalReivindicados = resultados.reduce((soma, r) => soma + r.reivindicados, 0);
    const totalConcluidos = resultados.reduce((soma, r) => soma + r.concluidos, 0);

    expect(totalReivindicados).toBe(1);
    expect(totalConcluidos).toBe(1);
    // 1 email para o comprador + 1 email para o artesao, sem duplicidade concorrente
    expect(emailsEnviados).toBe(2);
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

    // 2) Primeiro consumo envia as 2 notificacoes normalmente
    let totalEmailsDisparados = 0;
    const enviarEmailSpy: EnviadorEmailFn = async () => {
      totalEmailsDisparados += 1;
      return { enviado: true, canal: "log" };
    };

    const primeiroCiclo = await executarCicloProcessamento({
      workerId: "worker-idem-1",
      enviarEmailFn: enviarEmailSpy,
    });
    expect(primeiroCiclo.concluidos).toBe(1);
    expect(totalEmailsDisparados).toBe(2);

    // 3) Simula reentrega do mesmo evento (ex.: queda entre envio do email e commit de CONCLUIDO)
    await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET status = 'PENDENTE', disponivel_em = NOW(), processado_em = NULL
      WHERE evento_id = ${eventoId}
    `;

    const segundoCiclo = await executarCicloProcessamento({
      workerId: "worker-idem-2",
      enviarEmailFn: enviarEmailSpy,
    });
    expect(segundoCiclo.concluidos).toBe(1);
    // Nenhum email adicional foi disparado na reentrega
    expect(totalEmailsDisparados).toBe(2);

    const eventoReprocessado = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(eventoReprocessado!.status).toBe("CONCLUIDO");
    expect(eventoReprocessado!.resultadoResumo).toContain("0 enviada(s), 2 reaproveitada(s)");
    expect(await filaEventoPedidoRepository.listarNotificacoesPorPedidoId(pedidoId)).toHaveLength(2);
  });

  test("WorkerFilaPedidos inicia, processa eventos e encerra graciosamente", async () => {
    const { token } = await criarCenarioCheckout(5, 1);
    const resposta = await realizarCheckoutReal(token).expect(201);
    const pedidoId = Number(resposta.body.pedidoId);
    const eventoId = gerarEventoIdPedidoCriado(pedidoId);

    const worker = new WorkerFilaPedidos({
      workerId: "worker-loop-teste",
      intervaloMs: 5000,
      enviarEmailFn: async () => ({ enviado: true, canal: "log" }),
    });

    expect(worker.obterWorkerId()).toBe("worker-loop-teste");
    worker.iniciar();
    expect(worker.estaAtivo()).toBe(true);

    // Garante execucao deterministica do ciclo antes de encerrar o worker
    await worker.executarAgora();
    await worker.parar();

    expect(worker.estaAtivo()).toBe(false);
    const evento = await filaEventoPedidoRepository.buscarPorEventoId(eventoId);
    expect(evento!.status).toBe("CONCLUIDO");
  });
});
