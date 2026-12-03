import {
  CodigoRastreio,
  CodigoRastreioObrigatorio,
  Dinheiro,
  Quantidade,
  SituacaoPedido,
  TransicaoInvalida,
  ValorInvalido,
} from "../../src/vendas/negocio/dominio";

describe("Vendas · objetos de valor", () => {
  describe("Dinheiro", () => {
    test("guarda em centavos e soma sem erro de ponto flutuante", () => {
      const total = Dinheiro.deReais(0.1).somar(Dinheiro.deReais(0.2));
      expect(total.emReais()).toBe(0.3);
      expect(total.igual(Dinheiro.deReais("0.30"))).toBe(true);
    });

    test("multiplica pela quantidade", () => {
      expect(Dinheiro.deReais(34.9).multiplicar(3).emReais()).toBe(104.7);
    });

    test("rejeita valor negativo, não numérico e fator inválido", () => {
      expect(() => Dinheiro.deReais(-1)).toThrow(ValorInvalido);
      expect(() => Dinheiro.deReais("abc")).toThrow(ValorInvalido);
      expect(() => Dinheiro.zero().multiplicar(1.5)).toThrow(ValorInvalido);
      expect(() => Dinheiro.zero().multiplicar(-1)).toThrow(ValorInvalido);
    });

    test("é imutável: somar devolve outro objeto", () => {
      const dez = Dinheiro.deReais(10);
      dez.somar(Dinheiro.deReais(5));
      expect(dez.emReais()).toBe(10);
      expect(Object.isFrozen(dez)).toBe(true);
    });
  });

  describe("Quantidade", () => {
    test("aceita inteiro positivo", () => {
      expect(Quantidade.de(2).valor).toBe(2);
    });

    test.each([0, -1, 1.5])("rejeita %p", (valor) => {
      expect(() => Quantidade.de(valor)).toThrow(ValorInvalido);
    });
  });

  describe("CodigoRastreio", () => {
    test("remove espaços das pontas", () => {
      expect(CodigoRastreio.de("  BR123456789 ").valor).toBe("BR123456789");
    });

    test.each([null, undefined, "", "   "])("sem código (%p) lança CodigoRastreioObrigatorio", (valor) => {
      expect(() => CodigoRastreio.de(valor)).toThrow(CodigoRastreioObrigatorio);
    });

    test("rejeita código com mais de 50 caracteres", () => {
      expect(() => CodigoRastreio.de("X".repeat(51))).toThrow(ValorInvalido);
    });
  });

  describe("SituacaoPedido", () => {
    test("rejeita situação desconhecida", () => {
      expect(() => SituacaoPedido.de("PERDIDO")).toThrow(ValorInvalido);
    });

    test("Entregue e Cancelado são finais", () => {
      expect(SituacaoPedido.de("ENTREGUE").ehFinal()).toBe(true);
      expect(SituacaoPedido.de("CANCELADO").ehFinal()).toBe(true);
      expect(SituacaoPedido.de("PRONTO").ehFinal()).toBe(false);
    });

    test("a loja não volta o pedido para Pago nem tira um pedido Enviado de volta para produção", () => {
      expect(() => SituacaoPedido.de("PRONTO").irPara(SituacaoPedido.de("PAGO"))).toThrow(TransicaoInvalida);
      expect(() => SituacaoPedido.de("ENVIADO").irPara(SituacaoPedido.de("EM_PRODUCAO"))).toThrow(TransicaoInvalida);
    });

    test("Pronto pode ir para Enviado", () => {
      const nova = SituacaoPedido.de("PRONTO").irPara(SituacaoPedido.de("ENVIADO"));
      expect(nova.igual(SituacaoPedido.de("ENVIADO"))).toBe(true);
    });
  });
});
