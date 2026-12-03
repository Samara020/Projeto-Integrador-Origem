import os from "node:os";
import { performance } from "node:perf_hooks";
import {
  MONITOR_COLETOR_TIMEOUT_MS,
  MONITOR_COLETOR_URL,
  RECOMENDACAO_API_URL,
} from "../config";
import prisma from "../lib/prisma";
import { schemaResultadoBenchmark } from "../schemas/api.schemas";

const HISTORICO_MAXIMO = 30;
const TIMEOUT_PROBE_MS = 1500;

export type ResultadoBenchmark = ReturnType<typeof schemaResultadoBenchmark.parse>;

type CpuSnapshot = { total: number; ocioso: number };

function snapshotCpuSistema(): CpuSnapshot {
  const tempos = os.cpus().map((cpu) => cpu.times);
  return tempos.reduce(
    (acumulado, atual) => ({
      total:
        acumulado.total +
        atual.user +
        atual.nice +
        atual.sys +
        atual.irq +
        atual.idle,
      ocioso: acumulado.ocioso + atual.idle,
    }),
    { total: 0, ocioso: 0 },
  );
}

let cpuAnterior = snapshotCpuSistema();
let coletadoEmAnterior = performance.now();
let historico: ResultadoBenchmark[] = [];

export function registrarResultadoBenchmark(entrada: unknown): ResultadoBenchmark {
  const resultado = schemaResultadoBenchmark.parse(entrada);
  historico = [...historico, resultado].slice(-HISTORICO_MAXIMO);
  return resultado;
}

async function verificarModuloIa(): Promise<{
  status: "operacional" | "indisponivel" | "nao_configurado";
  latenciaMs: number | null;
  httpStatus: number | null;
}> {
  if (!RECOMENDACAO_API_URL) {
    return { status: "nao_configurado", latenciaMs: null, httpStatus: null };
  }

  const inicio = performance.now();
  try {
    const resposta = await fetch(
      `${RECOMENDACAO_API_URL.replace(/\/$/, "")}/readyz`,
      { signal: AbortSignal.timeout(TIMEOUT_PROBE_MS) },
    );
    return {
      status: resposta.ok ? "operacional" : "indisponivel",
      latenciaMs: performance.now() - inicio,
      httpStatus: resposta.status,
    };
  } catch {
    return {
      status: "indisponivel",
      latenciaMs: performance.now() - inicio,
      httpStatus: null,
    };
  }
}

export async function obterTelemetriaRede() {
  const instanteAtual = performance.now();
  const cpuAtual = snapshotCpuSistema();
  const cpuDecorrido = cpuAtual.total - cpuAnterior.total;
  const cpuOcioso = cpuAtual.ocioso - cpuAnterior.ocioso;
  const cpuSistemaPercentual =
    cpuDecorrido > 0
      ? Math.max(0, Math.min(100, ((cpuDecorrido - cpuOcioso) / cpuDecorrido) * 100))
      : null;
  const intervaloCpuMs = instanteAtual - coletadoEmAnterior;
  cpuAnterior = cpuAtual;
  coletadoEmAnterior = instanteAtual;

  let banco:
    | { status: "operacional"; erro: null }
    | { status: "indisponivel"; erro: string };
  let filas: { pendentes: number; processando: number; falharam: number } | null = null;
  try {
    const contagens = await prisma.$queryRaw<
      { status: string; quantidade: number }[]
    >`
      SELECT status, COUNT(*)::int AS quantidade
      FROM fila_evento_pedido
      GROUP BY status
    `;
    filas = { pendentes: 0, processando: 0, falharam: 0 };
    for (const linha of contagens) {
      if (linha.status === "PENDENTE") filas.pendentes = linha.quantidade;
      if (linha.status === "PROCESSANDO") filas.processando = linha.quantidade;
      if (linha.status === "FALHOU") filas.falharam = linha.quantidade;
    }
    banco = { status: "operacional", erro: null };
  } catch (erro) {
    console.error("[monitoramento] falha ao consultar PostgreSQL e fila de pedidos", erro);
    banco = { status: "indisponivel", erro: "Banco ou fila de pedidos indisponível." };
  }

  const moduloIa = await verificarModuloIa();
  const memoria = process.memoryUsage();

  return {
    coletadoEm: new Date().toISOString(),
    servicos: {
      api: { status: "operacional" as const },
      postgres: banco,
      moduloIa,
    },
    sistema: {
      cpuSistemaPercentual,
      intervaloCpuMs,
      memoria: {
        rssBytes: memoria.rss,
        heapUsadoBytes: memoria.heapUsed,
        heapTotalBytes: memoria.heapTotal,
        memoriaSistemaTotalBytes: os.totalmem(),
        memoriaSistemaLivreBytes: os.freemem(),
        uptimeSegundos: os.uptime(),
      },
    },
    filas: filas
      ? {
          eventosPedidoPendentes: filas.pendentes,
          eventosPedidoProcessando: filas.processando,
          eventosPedidoFalhos: filas.falharam,
        }
      : null,
    historico: [...historico].reverse(),
  };
}

const RECURSOS_COLETOR = new Set([
  "resumo",
  "hardware",
  "containers",
  "servicos",
  "eventos",
]);

const PARAMETROS_COLETOR = new Set([
  "ordenar",
  "algoritmo",
  "busca",
  "modoBusca",
  "severidade",
]);

export async function consultarColetorMonitoramento(
  recurso: string,
  query: Record<string, unknown>,
): Promise<{ status: number; payload: unknown }> {
  if (!RECURSOS_COLETOR.has(recurso)) {
    return {
      status: 400,
      payload: { mensagem: "Recurso de monitoramento inválido." },
    };
  }

  const base = MONITOR_COLETOR_URL.replace(/\/$/, "");
  const params = new URLSearchParams();
  for (const [chave, valor] of Object.entries(query)) {
    if (!PARAMETROS_COLETOR.has(chave)) continue;
    if (typeof valor === "string" && valor.trim() !== "") {
      params.set(chave, valor.trim().slice(0, 80));
    }
  }
  const qs = params.toString();
  const url = `${base}/api/monitor/${recurso}${qs ? `?${qs}` : ""}`;

  try {
    const resposta = await fetch(url, {
      signal: AbortSignal.timeout(MONITOR_COLETOR_TIMEOUT_MS),
    });
    const texto = await resposta.text();
    const dados = texto ? JSON.parse(texto) : null;
    if (!resposta.ok) {
      return {
        status: 502,
        payload: {
          disponivel: false,
          mensagem: "Coletor respondeu com erro.",
          dados,
        },
      };
    }
    return {
      status: 200,
      payload: {
        disponivel: true,
        dados,
      },
    };
  } catch {
    return {
      status: 503,
      payload: {
        disponivel: false,
        mensagem:
          "Coletor de monitoramento (monitor-coletor) indisponível. Suba o serviço via Docker Compose.",
      },
    };
  }
}
