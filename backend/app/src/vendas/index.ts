import { invalidarCacheProdutos } from "../lib/cache";
import { AtualizarSituacaoPedido } from "./negocio/aplicacao/atualizar-situacao-pedido";
import { LojaDoUsuarioViaCatalogo } from "./dados/loja-do-usuario";
import { PedidoRepositoryPrisma } from "./dados/pedido.repository.prisma";

/** Interface pública do contexto Vendas: monta os casos de uso com as implementações reais. */
export const vendas = {
  atualizarSituacaoPedido: new AtualizarSituacaoPedido(
    new PedidoRepositoryPrisma(),
    new LojaDoUsuarioViaCatalogo(),
    invalidarCacheProdutos
  ),
};
