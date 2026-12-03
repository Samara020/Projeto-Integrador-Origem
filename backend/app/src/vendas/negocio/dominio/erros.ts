/**
 * Erros do domínio de Vendas. Não conhecem HTTP: quem traduz para status é a camada de
 * apresentação (src/vendas/apresentacao/erros-http.ts).
 */
export class ErroDeDominio extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = new.target.name;
  }
}

/** Dado que viola a forma de um objeto de valor (ex.: dinheiro negativo). */
export class ValorInvalido extends ErroDeDominio {}

/** I5: só passa para Enviado com código de rastreio. */
export class CodigoRastreioObrigatorio extends ErroDeDominio {
  constructor() {
    super("Informe o código de rastreio para marcar como enviado.");
  }
}

/** I4: Entregue e Cancelado são finais. */
export class PedidoFinalizado extends ErroDeDominio {
  constructor(public readonly situacao: string) {
    super(`Pedido ja esta ${situacao} e nao pode mais ser alterado.`);
  }
}

/** I4: transição fora do fluxo permitido. */
export class TransicaoInvalida extends ErroDeDominio {
  constructor(public readonly de: string, public readonly para: string) {
    super(`Transicao invalida: ${de} para ${para}.`);
  }
}

/** I6: pedido com itens de várias lojas precisa ser dividido antes. */
export class PedidoDeVariasLojas extends ErroDeDominio {
  constructor() {
    super(
      "Pedidos com itens de múltiplas lojas não podem ser alterados globalmente. Separe em subpedidos antes."
    );
  }
}

/** I6: a loja não é dona dos itens. Responde como "não encontrado" para não revelar o pedido. */
export class PedidoNaoEncontrado extends ErroDeDominio {
  constructor() {
    super("Pedido nao encontrado.");
  }
}

/** I1: pedido sem itens. */
export class PedidoSemItens extends ErroDeDominio {
  constructor() {
    super("O pedido precisa ter pelo menos um item.");
  }
}
