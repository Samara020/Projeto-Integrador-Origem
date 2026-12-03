import { Pedido } from "../dominio";

/**
 * Porta de saída declarada no negócio e implementada na camada de dados
 * (src/vendas/dados/pedido.repository.prisma.ts). O domínio não conhece o Prisma.
 */
export interface PedidoRepository {
  /** Pedido com pelo menos um item da loja, ou null. */
  buscarDaLoja(pedidoId: string, lojaId: string): Promise<Pedido | null>;
  /** Grava a nova situação e o histórico. Deve rechecar a situação final dentro da transação. */
  salvarSituacao(pedido: Pedido, lojaId: string): Promise<void>;
}

export interface LojaDoUsuario {
  lojaIdDoUsuario(usuarioId: string): Promise<string | null>;
}
