import { PedidoNaoEncontrado } from "../dominio";
import { LojaDoUsuario, PedidoRepository } from "./portas";

export interface ResultadoAtualizacao {
  id: string;
  statusProducao: string;
  codigoRastreio: string | null;
}

/**
 * Caso de uso: a loja muda a situação do pedido (HU-14). Orquestra; quem decide é o agregado.
 */
export class AtualizarSituacaoPedido {
  constructor(
    private readonly pedidos: PedidoRepository,
    private readonly lojas: LojaDoUsuario,
    private readonly aoCancelar: () => void = () => {}
  ) {}

  async executar(entrada: {
    usuarioId: string;
    pedidoId: string;
    situacao: string;
    codigoRastreio?: string | null;
  }): Promise<ResultadoAtualizacao> {
    const lojaId = await this.lojas.lojaIdDoUsuario(entrada.usuarioId);
    const pedido = lojaId ? await this.pedidos.buscarDaLoja(entrada.pedidoId, lojaId) : null;
    if (!lojaId || !pedido) throw new PedidoNaoEncontrado();

    pedido.garantirQueLojaPodeAlterar(lojaId);
    pedido.alterarSituacao(entrada.situacao, entrada.codigoRastreio);

    await this.pedidos.salvarSituacao(pedido, lojaId);
    if (pedido.situacao === "CANCELADO") this.aoCancelar();

    return {
      id: pedido.id,
      statusProducao: pedido.situacao,
      codigoRastreio: entrada.codigoRastreio ?? null,
    };
  }
}
