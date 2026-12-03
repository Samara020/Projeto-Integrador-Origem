export type EventoDePedido =
  | { tipo: "PedidoEmProducao"; pedidoId: string; em: Date }
  | { tipo: "PedidoPronto"; pedidoId: string; em: Date }
  | { tipo: "PedidoEnviado"; pedidoId: string; codigoRastreio: string; em: Date }
  | { tipo: "PedidoEntregue"; pedidoId: string; em: Date }
  | { tipo: "PedidoCancelado"; pedidoId: string; em: Date };
