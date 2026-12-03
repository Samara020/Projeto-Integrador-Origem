export const PORT = Number(process.env.PORT ?? 4000);
export const CORS_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:3000";
export const RECOMENDACAO_API_URL = process.env.RECOMENDACAO_API_URL ?? "";
export const RECOMENDACAO_API_KEY =
  process.env.RECOMENDACAO_API_KEY ?? "origem-mockup-key";
export const RECOMENDACAO_TIMEOUT_MS = Number(
  process.env.RECOMENDACAO_TIMEOUT_MS ?? 2000
);

function inteiroPositivo(valor: string | undefined, padrao: number): number {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero > 0 ? Math.floor(numero) : padrao;
}

export const FILA_PEDIDOS_INTERVALO_MS = inteiroPositivo(
  process.env.FILA_PEDIDOS_INTERVALO_MS,
  2000
);
export const FILA_PEDIDOS_LOTE = inteiroPositivo(
  process.env.FILA_PEDIDOS_LOTE,
  5
);
export const FILA_PEDIDOS_LEASE_MS = inteiroPositivo(
  process.env.FILA_PEDIDOS_LEASE_MS,
  30000
);
export const FILA_PEDIDOS_MAX_TENTATIVAS = inteiroPositivo(
  process.env.FILA_PEDIDOS_MAX_TENTATIVAS,
  3
);
export const FILA_PEDIDOS_BACKOFF_BASE_MS = inteiroPositivo(
  process.env.FILA_PEDIDOS_BACKOFF_BASE_MS,
  2000
);
export const FILA_PEDIDOS_BACKOFF_TETO_MS = inteiroPositivo(
  process.env.FILA_PEDIDOS_BACKOFF_TETO_MS,
  60000
);

export const CACHE_HABILITADO = process.env.CACHE_HABILITADO !== "false";
export const CACHE_TTL_PRODUTOS_MS = inteiroPositivo(
  process.env.CACHE_TTL_PRODUTOS_MS,
  60000
);
export const CACHE_TTL_META_MS = inteiroPositivo(
  process.env.CACHE_TTL_META_MS,
  300000
);
export const CACHE_MAX_ENTRADAS = inteiroPositivo(
  process.env.CACHE_MAX_ENTRADAS,
  500
);

export const MONITOR_COLETOR_URL =
  process.env.MONITOR_COLETOR_URL ?? "http://monitor-coletor:4100";
export const MONITOR_COLETOR_TIMEOUT_MS = inteiroPositivo(
  process.env.MONITOR_COLETOR_TIMEOUT_MS,
  3000
);
