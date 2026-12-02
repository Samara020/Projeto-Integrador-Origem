import {
  calcularBackoffMs,
  construirEventoPedidoCriado,
  gerarEventoIdPedidoCriado,
  sanitizarMensagemErro,
  TIPO_EVENTO_PEDIDO_CRIADO,
  validarPayloadPedidoCriado,
  VERSAO_PAYLOAD_PEDIDO_CRIADO,
} from "../src/services/eventos-pedido.contract";

describe("Contrato de eventos pós-pedido (testes unitários puros sem banco)", () => {
  test("gerarEventoIdPedidoCriado produz identificador deterministico e estavel", () => {
    expect(gerarEventoIdPedidoCriado(501)).toBe("pedido.criado:501");
    expect(gerarEventoIdPedidoCriado(501)).toBe(gerarEventoIdPedidoCriado(501));
    expect(() => gerarEventoIdPedidoCriado(0)).toThrow();
    expect(() => gerarEventoIdPedidoCriado(-10)).toThrow();
    expect(() => gerarEventoIdPedidoCriado(1.5)).toThrow();
  });

  test("construirEventoPedidoCriado monta payload minimo sem PII sensivel", () => {
    const criadoEm = new Date("2026-12-02T12:00:00.000Z");
    const evento = construirEventoPedidoCriado({
      pedidoId: 501,
      usuarioId: 101,
      statusPedido: "AGUARDANDO_PAGAMENTO",
      valorFrete: 18,
      valorTotal: 398,
      quantidadeItens: 2,
      criadoEm,
    });

    expect(evento.eventoId).toBe("pedido.criado:501");
    expect(evento.tipoEvento).toBe(TIPO_EVENTO_PEDIDO_CRIADO);
    expect(evento.versaoPayload).toBe(VERSAO_PAYLOAD_PEDIDO_CRIADO);
    expect(Object.keys(evento.payload).sort()).toEqual([
      "criadoEm",
      "eventoId",
      "pedidoId",
      "quantidadeItens",
      "statusPedido",
      "tipoEvento",
      "usuarioId",
      "valorFrete",
      "valorTotal",
      "versao",
    ]);
    expect(evento.payload).toEqual({
      versao: 1,
      eventoId: "pedido.criado:501",
      tipoEvento: "pedido.criado",
      pedidoId: 501,
      usuarioId: 101,
      statusPedido: "AGUARDANDO_PAGAMENTO",
      valorFrete: 18,
      valorTotal: 398,
      quantidadeItens: 2,
      criadoEm: "2026-12-02T12:00:00.000Z",
    });
  });

  test("validarPayloadPedidoCriado rejeita payload incompleto ou com data invalida", () => {
    expect(() => validarPayloadPedidoCriado({})).toThrow();
    expect(() =>
      validarPayloadPedidoCriado({
        versao: 1,
        eventoId: "pedido.criado:10",
        tipoEvento: "pedido.criado",
        pedidoId: 10,
        usuarioId: 2,
        statusPedido: "AGUARDANDO_PAGAMENTO",
        valorFrete: 18,
        valorTotal: 118,
        quantidadeItens: 1,
        criadoEm: "data-invalida",
      })
    ).toThrow();
  });

  test("calcularBackoffMs aplica crescimento exponencial com teto maximo", () => {
    expect(calcularBackoffMs(1, 1000, 10000)).toBe(1000);
    expect(calcularBackoffMs(2, 1000, 10000)).toBe(2000);
    expect(calcularBackoffMs(3, 1000, 10000)).toBe(4000);
    expect(calcularBackoffMs(4, 1000, 10000)).toBe(8000);
    expect(calcularBackoffMs(5, 1000, 10000)).toBe(10000);
  });

  test("sanitizarMensagemErro redige URLs, credenciais, tokens, e-mails e CPF", () => {
    const bruto =
      "Falha ao conectar em postgresql://origem_user:supersecret@localhost:5433/origem_db " +
      "para cliente@exemplo.com CPF 123.456.789-01 com Bearer tok_abc123 e password=segredo";
    const limpo = sanitizarMensagemErro(bruto);

    expect(limpo).not.toContain("supersecret");
    expect(limpo).not.toContain("cliente@exemplo.com");
    expect(limpo).not.toContain("123.456.789-01");
    expect(limpo).not.toContain("tok_abc123");
    expect(limpo).not.toContain("segredo");
    expect(limpo).toContain("[URL_REDIGIDA]");
    expect(limpo).toContain("[EMAIL_REDIGIDO]");
    expect(limpo).toContain("[CPF_REDIGIDO]");
    expect(limpo).toContain("[SEGREDO_REDIGIDO]");
  });
});
