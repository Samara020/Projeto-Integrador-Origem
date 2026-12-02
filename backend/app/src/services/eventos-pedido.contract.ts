import { z } from "zod";

export const TIPO_EVENTO_PEDIDO_CRIADO = "pedido.criado" as const;
export const VERSAO_PAYLOAD_PEDIDO_CRIADO = 1 as const;

export const schemaPayloadPedidoCriado = z.object({
  versao: z.literal(VERSAO_PAYLOAD_PEDIDO_CRIADO),
  eventoId: z.string().trim().min(1).max(120),
  tipoEvento: z.literal(TIPO_EVENTO_PEDIDO_CRIADO),
  pedidoId: z.number().int().positive(),
  usuarioId: z.number().int().positive(),
  statusPedido: z.string().trim().min(1).max(30),
  valorFrete: z.number().nonnegative(),
  valorTotal: z.number().nonnegative(),
  quantidadeItens: z.number().int().positive(),
  criadoEm: z
    .string()
    .trim()
    .min(1)
    .refine((valor) => !Number.isNaN(Date.parse(valor)), "Data ISO invalida em criadoEm."),
});

export type PayloadPedidoCriado = z.infer<typeof schemaPayloadPedidoCriado>;

export function gerarEventoIdPedidoCriado(pedidoId: number): string {
  if (!Number.isInteger(pedidoId) || pedidoId <= 0) {
    throw new Error("pedidoId invalido para gerar eventoId.");
  }
  return `${TIPO_EVENTO_PEDIDO_CRIADO}:${pedidoId}`;
}

export function construirEventoPedidoCriado(dados: {
  pedidoId: number;
  usuarioId: number;
  statusPedido: string;
  valorFrete: number;
  valorTotal: number;
  quantidadeItens: number;
  criadoEm: Date;
}): {
  eventoId: string;
  tipoEvento: typeof TIPO_EVENTO_PEDIDO_CRIADO;
  versaoPayload: typeof VERSAO_PAYLOAD_PEDIDO_CRIADO;
  pedidoId: number;
  payload: PayloadPedidoCriado;
} {
  const eventoId = gerarEventoIdPedidoCriado(dados.pedidoId);
  const payload = schemaPayloadPedidoCriado.parse({
    versao: VERSAO_PAYLOAD_PEDIDO_CRIADO,
    eventoId,
    tipoEvento: TIPO_EVENTO_PEDIDO_CRIADO,
    pedidoId: dados.pedidoId,
    usuarioId: dados.usuarioId,
    statusPedido: dados.statusPedido,
    valorFrete: Number(Number(dados.valorFrete).toFixed(2)),
    valorTotal: Number(Number(dados.valorTotal).toFixed(2)),
    quantidadeItens: dados.quantidadeItens,
    criadoEm: dados.criadoEm.toISOString(),
  });

  return {
    eventoId,
    tipoEvento: TIPO_EVENTO_PEDIDO_CRIADO,
    versaoPayload: VERSAO_PAYLOAD_PEDIDO_CRIADO,
    pedidoId: dados.pedidoId,
    payload,
  };
}

export function validarPayloadPedidoCriado(raw: unknown): PayloadPedidoCriado {
  return schemaPayloadPedidoCriado.parse(raw);
}

export function calcularBackoffMs(
  tentativaAtual: number,
  baseMs: number,
  tetoMs = 60_000
): number {
  const baseSegura = Math.max(0, Math.floor(baseMs));
  const tetoSeguro = Math.max(baseSegura, Math.floor(tetoMs));
  const expoente = Math.max(0, tentativaAtual - 1);
  const calculado = baseSegura * Math.pow(2, expoente);
  return Math.min(calculado, tetoSeguro);
}
