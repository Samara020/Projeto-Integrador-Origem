import {
  CodigoRastreioObrigatorio,
  ErroDeDominio,
  PedidoDeVariasLojas,
  PedidoFinalizado,
  PedidoNaoEncontrado,
  TransicaoInvalida,
} from "../negocio/dominio";

/**
 * Apresentação: traduz erro de domínio em status HTTP. O domínio não sabe que existe HTTP;
 * o middleware de erro (src/middleware/error.ts) chama esta função.
 */
export function statusHttpDe(erro: ErroDeDominio): number {
  if (erro instanceof PedidoNaoEncontrado) return 404;
  if (erro instanceof PedidoFinalizado) return 409;
  if (erro instanceof PedidoDeVariasLojas) return 409;
  if (erro instanceof TransicaoInvalida) return 409;
  if (erro instanceof CodigoRastreioObrigatorio) return 400;
  return 400;
}
