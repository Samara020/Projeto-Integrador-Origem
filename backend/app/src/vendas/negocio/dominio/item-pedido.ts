import { Dinheiro } from "./dinheiro";
import { Quantidade } from "./quantidade";

/** Entidade do agregado Pedido. O preço é congelado no momento da compra (RN12). */
export class ItemPedido {
  constructor(
    readonly produtoId: string,
    readonly lojaId: string | null,
    readonly quantidade: Quantidade,
    readonly precoCongelado: Dinheiro
  ) {}

  /** I2: subtotal = preço congelado × quantidade; nunca vem de fora. */
  subtotal(): Dinheiro {
    return this.precoCongelado.multiplicar(this.quantidade.valor);
  }
}
