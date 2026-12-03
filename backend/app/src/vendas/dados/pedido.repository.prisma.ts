import { pedidoRepository } from "../../repositories/pedido.repository";
import { Dinheiro, ItemPedido, Pedido, Quantidade } from "../negocio/dominio";
import { PedidoRepository } from "../negocio/aplicacao/portas";

/**
 * Dados: implementa a porta PedidoRepository do negócio com o Prisma. Converte a linha do
 * banco no agregado (reconstituir) e grava o que o agregado decidiu.
 */
export class PedidoRepositoryPrisma implements PedidoRepository {
  async buscarDaLoja(pedidoId: string, lojaId: string): Promise<Pedido | null> {
    const linha: any = await pedidoRepository.buscarDaLoja(pedidoId, lojaId);
    if (!linha) return null;
    return Pedido.reconstituir({
      id: String(linha.id),
      situacao: linha.status,
      frete: Dinheiro.deReais(Number(linha.valorFrete ?? 0)),
      itens: (linha.itens ?? []).map(
        (i: any) =>
          new ItemPedido(
            String(i.produtoId),
            i.produto?.lojaId === undefined || i.produto?.lojaId === null ? null : String(i.produto.lojaId),
            Quantidade.de(Number(i.quantidade)),
            Dinheiro.deReais(Number(i.precoUnitario))
          )
      ),
    });
  }

  async salvarSituacao(pedido: Pedido, lojaId: string): Promise<void> {
    // A transação do repositório trava a linha (SELECT ... FOR UPDATE), recheca se o pedido
    // já ficou final por outra requisição e repõe o estoque no cancelamento.
    await pedidoRepository.atualizarStatus(pedido.id, {
      status: pedido.situacao,
      codigoRastreio: pedido.situacao === "ENVIADO" ? pedido.codigoRastreio : null,
      lojaId,
    });
  }
}
