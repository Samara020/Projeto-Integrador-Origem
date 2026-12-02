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

/**
 * Remove credenciais, tokens, URLs de conexao e dados pessoais (e-mail, CPF)
 * antes de persistir ou registrar mensagens de erro para diagnostico.
 */
export function sanitizarMensagemErro(texto: string, limite = 1000): string {
  const base = (texto || "Erro desconhecido no processamento do evento.").trim();
  const redigido = base
    .replace(/(?:postgres(?:ql)?|https?|rediss?|amqps?|smtps?):\/\/[^\s"'<>]+/gi, "[URL_REDIGIDA]")
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [SEGREDO_REDIGIDO]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[SEGREDO_REDIGIDO]")
    .replace(
      /\b(password|passwd|senha|secret|token|api[_-]?key)\s*[:=]\s*[^\s,;'"&]+/gi,
      "$1=[SEGREDO_REDIGIDO]"
    )
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL_REDIGIDO]")
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[CPF_REDIGIDO]");

  if (redigido.length <= limite) return redigido;
  return `${redigido.slice(0, Math.max(0, limite - 3))}...`;
}
