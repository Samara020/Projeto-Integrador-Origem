import {
  CodigoRastreioObrigatorio,
  Dinheiro,
  ItemPedido,
  Pedido,
  PedidoDeVariasLojas,
  PedidoFinalizado,
  PedidoNaoEncontrado,
  PedidoSemItens,
  Quantidade,
  TransicaoInvalida,
} from "../../src/vendas/negocio/dominio";
import { umPedido } from "./fabrica";

const agora = new Date("2026-12-03T12:00:00.000Z");

describe("Vendas · agregado Pedido", () => {
  test("I1 · pedido sem itens não existe", () => {
    expect(() =>
      Pedido.reconstituir({ id: "1", itens: [], frete: Dinheiro.zero(), situacao: "NOVO" })
    ).toThrow(PedidoSemItens);
  });

  test("I2 · total = soma dos subtotais (preço congelado × quantidade) + frete", () => {
    const pedido = Pedido.reconstituir({
      id: "1",
      situacao: "PAGO",
      frete: Dinheiro.deReais(18),
      itens: [
        new ItemPedido("201", "7", Quantidade.de(2), Dinheiro.deReais(45.5)),
        new ItemPedido("202", "7", Quantidade.de(1), Dinheiro.deReais(120)),
      ],
    });
    expect(pedido.total().emReais()).toBe(229);
  });

  describe("TC07 · enviar (I5)", () => {
    test("sem código de rastreio o pedido continua Pronto e nada vai para o histórico", () => {
      const pedido = umPedido({ situacao: "PRONTO" });
      expect(() => pedido.enviar(undefined, agora)).toThrow(CodigoRastreioObrigatorio);
      expect(() => pedido.enviar("  ", agora)).toThrow("Informe o código de rastreio para marcar como enviado.");
      expect(pedido.situacao).toBe("PRONTO");
      expect(pedido.historico).toHaveLength(0);
      expect(pedido.eventos).toHaveLength(0);
    });

    test("com código válido passa para Enviado, registra data e código e publica PedidoEnviado", () => {
      const pedido = umPedido({ situacao: "PRONTO" });
      pedido.enviar("BR123456789", agora);
      expect(pedido.situacao).toBe("ENVIADO");
      expect(pedido.codigoRastreio).toBe("BR123456789");
      expect(pedido.historico).toEqual([{ situacao: "ENVIADO", em: agora, codigoRastreio: "BR123456789" }]);
      expect(pedido.eventos).toEqual([
        { tipo: "PedidoEnviado", pedidoId: "1042", codigoRastreio: "BR123456789", em: agora },
      ]);
    });
  });

  describe("TC07 · transições (I4)", () => {
    test("segue o fluxo Pago → Em produção → Pronto → Enviado → Entregue", () => {
      const pedido = umPedido({ situacao: "PAGO" });
      pedido.iniciarProducao(agora);
      pedido.marcarPronto(agora);
      pedido.enviar("BR1", agora);
      pedido.confirmarEntrega(agora);
      expect(pedido.situacao).toBe("ENTREGUE");
      expect(pedido.eventos.map((e) => e.tipo)).toEqual([
        "PedidoEmProducao",
        "PedidoPronto",
        "PedidoEnviado",
        "PedidoEntregue",
      ]);
    });

    test.each(["ENTREGUE", "CANCELADO"])("pedido %s não pode mais ser alterado", (situacao) => {
      const pedido = umPedido({ situacao });
      expect(() => pedido.cancelar(agora)).toThrow(PedidoFinalizado);
      expect(() => pedido.enviar("BR1", agora)).toThrow(/nao pode mais ser alterado/);
      expect(pedido.situacao).toBe(situacao);
    });

    test("cancelar publica PedidoCancelado", () => {
      const pedido = umPedido({ situacao: "PAGO" });
      pedido.cancelar(agora);
      expect(pedido.situacao).toBe("CANCELADO");
      expect(pedido.eventos[0].tipo).toBe("PedidoCancelado");
    });

    test("pedido Enviado não volta para Pronto", () => {
      const pedido = umPedido({ situacao: "ENVIADO", codigoRastreio: "BR1" });
      expect(() => pedido.marcarPronto(agora)).toThrow(TransicaoInvalida);
      expect(pedido.situacao).toBe("ENVIADO");
    });

    test("alterarSituacao encaminha para o comportamento certo", () => {
      const pedido = umPedido({ situacao: "NOVO" });
      pedido.alterarSituacao("EM_PRODUCAO", null, agora);
      pedido.alterarSituacao("PRONTO", null, agora);
      pedido.alterarSituacao("ENVIADO", "BR9", agora);
      pedido.alterarSituacao("ENTREGUE", null, agora);
      expect(pedido.situacao).toBe("ENTREGUE");
      expect(() => umPedido({ situacao: "NOVO" }).alterarSituacao("PAGO")).toThrow(TransicaoInvalida);
    });

    test("alterarSituacao para Cancelado cancela", () => {
      const pedido = umPedido({ situacao: "PRONTO" });
      pedido.alterarSituacao("CANCELADO");
      expect(pedido.situacao).toBe("CANCELADO");
    });
  });

  describe("TC07 · loja dona do pedido (I6)", () => {
    test("outra loja recebe 'não encontrado', sem revelar que o pedido existe", () => {
      expect(() => umPedido({ lojas: ["7"] }).garantirQueLojaPodeAlterar("8")).toThrow(PedidoNaoEncontrado);
    });

    test("pedido com itens de várias lojas precisa ser dividido antes", () => {
      expect(() => umPedido({ lojas: ["7", "8"] }).garantirQueLojaPodeAlterar("7")).toThrow(PedidoDeVariasLojas);
    });

    test("a loja dona pode alterar", () => {
      expect(() => umPedido({ lojas: ["7", "7"] }).garantirQueLojaPodeAlterar("7")).not.toThrow();
    });
  });
});
