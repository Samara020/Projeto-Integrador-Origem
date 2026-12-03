import { CodigoRastreio } from "./codigo-rastreio";
import { Dinheiro } from "./dinheiro";
import {
  CodigoRastreioObrigatorio,
  PedidoDeVariasLojas,
  PedidoFinalizado,
  PedidoNaoEncontrado,
  PedidoSemItens,
} from "./erros";
import { EventoDePedido } from "./eventos";
import { ItemPedido } from "./item-pedido";
import { SituacaoPedido } from "./situacao-pedido";

export interface RegistroDeSituacao {
  situacao: string;
  em: Date;
  codigoRastreio: string | null;
}

/**
 * Raiz do agregado Pedido (contexto Vendas). Expõe comportamentos, não setters:
 * cada método valida as invariantes antes de mudar o estado.
 *
 * I1 pelo menos um item · I2 total calculado · I4 transições e finais
 * I5 Enviado exige rastreio · I6 só a loja dona altera; pedido multiloja é dividido antes
 */
export class Pedido {
  private _situacao: SituacaoPedido;
  private _codigoRastreio: CodigoRastreio | null;
  private readonly _historico: RegistroDeSituacao[] = [];
  private readonly _eventos: EventoDePedido[] = [];

  private constructor(
    readonly id: string,
    private readonly itens: readonly ItemPedido[],
    readonly frete: Dinheiro,
    situacao: SituacaoPedido,
    codigoRastreio: CodigoRastreio | null
  ) {
    if (itens.length === 0) throw new PedidoSemItens();
    this._situacao = situacao;
    this._codigoRastreio = codigoRastreio;
  }

  /** Recria um pedido que já existe (vindo do repositório). */
  static reconstituir(dados: {
    id: string;
    itens: ItemPedido[];
    frete: Dinheiro;
    situacao: string;
    codigoRastreio?: string | null;
  }): Pedido {
    return new Pedido(
      dados.id,
      dados.itens,
      dados.frete,
      SituacaoPedido.de(dados.situacao),
      dados.codigoRastreio ? CodigoRastreio.de(dados.codigoRastreio) : null
    );
  }

  get situacao(): string {
    return this._situacao.valor;
  }

  get codigoRastreio(): string | null {
    return this._codigoRastreio?.valor ?? null;
  }

  /** Registros novos desde que o pedido foi carregado (o repositório grava no histórico). */
  get historico(): readonly RegistroDeSituacao[] {
    return this._historico;
  }

  /** Eventos de domínio gerados e ainda não publicados. */
  get eventos(): readonly EventoDePedido[] {
    return this._eventos;
  }

  /** I2: total = soma dos subtotais + frete. */
  total(): Dinheiro {
    return this.itens.reduce((soma, item) => soma.somar(item.subtotal()), this.frete);
  }

  lojas(): Set<string> {
    return new Set(
      this.itens.map((i) => i.lojaId).filter((l): l is string => l !== null && l !== undefined)
    );
  }

  /** I6: a loja precisa ser dona de todos os itens. */
  garantirQueLojaPodeAlterar(lojaId: string): void {
    const lojas = this.lojas();
    if (!lojas.has(lojaId)) throw new PedidoNaoEncontrado();
    if (lojas.size > 1) throw new PedidoDeVariasLojas();
  }

  iniciarProducao(agora = new Date()): void {
    this.mudarPara("EM_PRODUCAO", null, agora);
    this._eventos.push({ tipo: "PedidoEmProducao", pedidoId: this.id, em: agora });
  }

  marcarPronto(agora = new Date()): void {
    this.mudarPara("PRONTO", null, agora);
    this._eventos.push({ tipo: "PedidoPronto", pedidoId: this.id, em: agora });
  }

  /** I5: sem código de rastreio o pedido não muda. */
  enviar(codigo: string | null | undefined, agora = new Date()): void {
    this.garantirQueNaoEstaFinalizado();
    if (!codigo || !codigo.trim()) throw new CodigoRastreioObrigatorio();
    const rastreio = CodigoRastreio.de(codigo);
    this.mudarPara("ENVIADO", rastreio, agora);
    this._codigoRastreio = rastreio;
    this._eventos.push({
      tipo: "PedidoEnviado",
      pedidoId: this.id,
      codigoRastreio: rastreio.valor,
      em: agora,
    });
  }

  confirmarEntrega(agora = new Date()): void {
    this.mudarPara("ENTREGUE", null, agora);
    this._eventos.push({ tipo: "PedidoEntregue", pedidoId: this.id, em: agora });
  }

  cancelar(agora = new Date()): void {
    this.mudarPara("CANCELADO", null, agora);
    this._eventos.push({ tipo: "PedidoCancelado", pedidoId: this.id, em: agora });
  }

  /** Atalho usado pela tela do artesão, que manda a situação de destino. */
  alterarSituacao(destino: string, codigoRastreio?: string | null, agora = new Date()): void {
    switch (SituacaoPedido.de(destino).valor) {
      case "EM_PRODUCAO":
        return this.iniciarProducao(agora);
      case "PRONTO":
        return this.marcarPronto(agora);
      case "ENVIADO":
        return this.enviar(codigoRastreio, agora);
      case "ENTREGUE":
        return this.confirmarEntrega(agora);
      case "CANCELADO":
        return this.cancelar(agora);
      default:
        return this.mudarPara(destino, null, agora);
    }
  }

  private garantirQueNaoEstaFinalizado(): void {
    if (this._situacao.ehFinal()) throw new PedidoFinalizado(this._situacao.valor);
  }

  private mudarPara(destino: string, rastreio: CodigoRastreio | null, agora: Date): void {
    this.garantirQueNaoEstaFinalizado();
    this._situacao = this._situacao.irPara(SituacaoPedido.de(destino));
    this._historico.push({
      situacao: this._situacao.valor,
      em: agora,
      codigoRastreio: rastreio?.valor ?? null,
    });
  }
}
