import { TransicaoInvalida, ValorInvalido } from "./erros";

export const SITUACOES = [
  "NOVO",
  "PAGO",
  "EM_PRODUCAO",
  "PRONTO",
  "ENVIADO",
  "ENTREGUE",
  "CANCELADO",
] as const;

export type Situacao = (typeof SITUACOES)[number];

const FINAIS: readonly Situacao[] = ["ENTREGUE", "CANCELADO"];

/**
 * Para onde a loja pode levar o pedido a partir de cada situação (I4).
 * A loja nunca marca um pedido como NOVO ou PAGO: isso é do checkout e do pagamento.
 * Ela pode pular etapas (ex.: peça pronta à pronta-entrega vai direto para Enviado).
 */
const DESTINOS_DA_LOJA: Record<Situacao, readonly Situacao[]> = {
  NOVO: ["EM_PRODUCAO", "PRONTO", "ENVIADO", "CANCELADO"],
  PAGO: ["EM_PRODUCAO", "PRONTO", "ENVIADO", "CANCELADO"],
  EM_PRODUCAO: ["EM_PRODUCAO", "PRONTO", "ENVIADO", "CANCELADO"],
  PRONTO: ["EM_PRODUCAO", "PRONTO", "ENVIADO", "CANCELADO"],
  ENVIADO: ["ENVIADO", "ENTREGUE", "CANCELADO"],
  ENTREGUE: [],
  CANCELADO: [],
};

/** Objeto de valor: situação do pedido e as transições que ela permite. */
export class SituacaoPedido {
  private constructor(readonly valor: Situacao) {
    Object.freeze(this);
  }

  static de(valor: string): SituacaoPedido {
    if (!(SITUACOES as readonly string[]).includes(valor)) {
      throw new ValorInvalido(`Situacao de pedido desconhecida: ${valor}.`);
    }
    return new SituacaoPedido(valor as Situacao);
  }

  ehFinal(): boolean {
    return FINAIS.includes(this.valor);
  }

  podeIrPara(destino: SituacaoPedido): boolean {
    return DESTINOS_DA_LOJA[this.valor].includes(destino.valor);
  }

  /** Devolve a nova situação ou lança TransicaoInvalida. */
  irPara(destino: SituacaoPedido): SituacaoPedido {
    if (!this.podeIrPara(destino)) throw new TransicaoInvalida(this.valor, destino.valor);
    return destino;
  }

  igual(outra: SituacaoPedido): boolean {
    return this.valor === outra.valor;
  }
}
