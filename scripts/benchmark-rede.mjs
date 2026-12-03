// Mede latência e falhas observadas em requisições HTTP locais; não captura pacotes IP.
// Uso:
//   node scripts/benchmark-rede.mjs --cenario=api --cenario=modulo-ia
//   ADMIN_BEARER_TOKEN=... node scripts/benchmark-rede.mjs --cenario=api --cenario=modulo-ia

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";

const BACKEND_URL = (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
const IA_URL = (process.env.IA_BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const ADMIN_TOKEN = process.env.ADMIN_BEARER_TOKEN;
const WARMUPS = inteiroEnv("BENCH_WARMUPS", 5);
const REPETICOES = inteiroEnv("BENCH_REPEATS", 100);
const TIMEOUT_MS = inteiroEnv("BENCH_TIMEOUT_MS", 3000);

function inteiroEnv(nome, padrao) {
  const valor = Number(process.env[nome] ?? padrao);
  if (!Number.isInteger(valor) || valor < (nome === "BENCH_WARMUPS" ? 0 : 1)) {
    throw new Error(`${nome} deve ser um inteiro válido.`);
  }
  return valor;
}

function argumentos() {
  const cenarios = [];
  let anexar = false;
  let saida = process.env.BENCH_OUTPUT ?? "docs/benchmark_rede_brutas.csv";
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith("--cenario=")) cenarios.push(arg.slice("--cenario=".length));
    else if (arg.startsWith("--scenarios=")) cenarios.push(...arg.slice("--scenarios=".length).split(","));
    else if (arg === "--anexar" || arg === "--append") anexar = true;
    else if (arg.startsWith("--saida=")) saida = arg.slice("--saida=".length);
  }
  return { cenarios: cenarios.length ? cenarios : ["api", "modulo-ia"], anexar, saida };
}

function somaCpu(cpus = os.cpus()) {
  return cpus.reduce(
    (soma, cpu) => {
      const total = Object.values(cpu.times).reduce((a, b) => a + b, 0);
      soma.total += total;
      soma.ocioso += cpu.times.idle;
      return soma;
    },
    { total: 0, ocioso: 0 },
  );
}

function diferencas(a, b) {
  const total = b.total - a.total;
  return total > 0 ? Math.max(0, Math.min(100, ((total - (b.ocioso - a.ocioso)) / total) * 100)) : null;
}

function percentil(amostras, proporcao) {
  const ordenadas = [...amostras].sort((a, b) => a - b);
  return ordenadas[Math.max(0, Math.ceil(ordenadas.length * proporcao) - 1)] ?? 0;
}

function calcularMetricas(amostras, tamanhoTransferido, duracaoMs, falhas, timeouts) {
  const latencias = amostras.map((amostra) => amostra.latenciaMs);
  const soma = latencias.reduce((acumulado, valor) => acumulado + valor, 0);
  const media = latencias.length ? soma / latencias.length : 0;
  const desvioPadraoMs = latencias.length
    ? Math.sqrt(latencias.reduce((acumulado, valor) => acumulado + (valor - media) ** 2, 0) / latencias.length)
    : 0;
  const diferencasConsecutivas = latencias.slice(1).map((valor, indice) => Math.abs(valor - latencias[indice]));
  const jitterMs = diferencasConsecutivas.length
    ? diferencasConsecutivas.reduce((acumulado, valor) => acumulado + valor, 0) / diferencasConsecutivas.length
    : 0;
  const sucessos = amostras.filter((amostra) => amostra.sucesso).length;
  const duracaoSegundos = duracaoMs / 1000;

  return {
    totalRequisicoes: amostras.length,
    requisicoesBemSucedidas: sucessos,
    requisicoesFalhas: falhas,
    timeouts,
    latenciaMs: {
      media,
      minimo: latencias.length ? Math.min(...latencias) : 0,
      maximo: latencias.length ? Math.max(...latencias) : 0,
      p95: percentil(latencias, 0.95),
      p99: percentil(latencias, 0.99),
    },
    desvioPadraoMs,
    jitterMs,
    vazao: {
      requisicoesPorSegundo: duracaoSegundos > 0 ? sucessos / duracaoSegundos : 0,
      kilobytesPorSegundo: duracaoSegundos > 0 ? tamanhoTransferido / 1024 / duracaoSegundos : 0,
      bytesTransferidos: tamanhoTransferido,
    },
    perdaPercentual: amostras.length ? (falhas / amostras.length) * 100 : 0,
  };
}

async function solicitar(url, { medir = true } = {}) {
  const inicio = performance.now();
  try {
    const resposta = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const bytes = (await resposta.arrayBuffer()).byteLength;
    const latenciaMs = performance.now() - inicio;
    return {
      latenciaMs,
      bytes,
      sucesso: resposta.ok,
      statusHttp: resposta.status,
      timeout: false,
      erro: resposta.ok ? "" : `HTTP ${resposta.status}`,
    };
  } catch (erro) {
    return {
      latenciaMs: performance.now() - inicio,
      bytes: 0,
      sucesso: false,
      statusHttp: 0,
      timeout: erro?.name === "TimeoutError" || erro?.name === "AbortError",
      erro: erro instanceof Error ? erro.name : "Falha de conexão",
      medir,
    };
  }
}

function gitInfo() {
  try {
    return {
      commit: execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(),
      branch: execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim(),
    };
  } catch {
    return { commit: "desconhecido", branch: "desconhecido" };
  }
}

async function lerFilasBackend() {
  if (!ADMIN_TOKEN) return null;
  try {
    const resposta = await fetch(`${BACKEND_URL}/admin/monitoramento/rede`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!resposta.ok) return null;
    const telemetria = await resposta.json();
    return telemetria.filas ?? null;
  } catch {
    return null;
  }
}

async function publicarResultado(resultado) {
  if (!ADMIN_TOKEN) return false;
  const resposta = await fetch(`${BACKEND_URL}/admin/monitoramento/rede/benchmarks`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ADMIN_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(resultado),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!resposta.ok) {
    throw new Error(`Não foi possível registrar o benchmark no backend (HTTP ${resposta.status}).`);
  }
  return true;
}

async function executarCenario(nome, definicao) {
  for (let indice = 0; indice < WARMUPS; indice += 1) {
    await solicitar(definicao.url, { medir: false });
  }

  const amostras = [];
  let bytesTransferidos = 0;
  let falhas = 0;
  let timeouts = 0;
  const inicioCpu = somaCpu();
  const inicio = performance.now();

  for (let repeticao = 1; repeticao <= REPETICOES; repeticao += 1) {
    const amostra = await solicitar(definicao.url);
    amostras.push({ repeticao, ...amostra });
    bytesTransferidos += amostra.bytes;
    if (!amostra.sucesso) falhas += 1;
    if (amostra.timeout) timeouts += 1;
  }

  const fim = performance.now();
  const sistemaCpu = diferencas(inicioCpu, somaCpu());
  const memoria = process.memoryUsage();
  const metricas = calcularMetricas(amostras, bytesTransferidos, fim - inicio, falhas, timeouts);
  const resultado = {
    medidoEm: new Date().toISOString(),
    cenario: nome,
    destino: definicao.destino,
    ...metricas,
  };
  const filas = await lerFilasBackend();

  console.log(
    `[${nome}] latência=${metricas.latenciaMs.media.toFixed(2)} ms ` +
    `(min=${metricas.latenciaMs.minimo.toFixed(2)}, max=${metricas.latenciaMs.maximo.toFixed(2)}, ` +
    `P95=${metricas.latenciaMs.p95.toFixed(2)}, P99=${metricas.latenciaMs.p99.toFixed(2)}) | ` +
    `vazão=${metricas.vazao.requisicoesPorSegundo.toFixed(2)} req/s, ` +
    `${metricas.vazao.kilobytesPorSegundo.toFixed(2)} KB/s | ` +
    `falhas=${falhas}/${REPETICOES} (${metricas.perdaPercentual.toFixed(2)}%) | ` +
    `jitter=${metricas.jitterMs.toFixed(2)} ms | CPU SO=${sistemaCpu?.toFixed(1) ?? "n/d"}%`,
  );
  console.log(
    `[${nome}] processo benchmark: RSS=${(memoria.rss / 1024 / 1024).toFixed(1)} MB, ` +
    `heap=${(memoria.heapUsed / 1024 / 1024).toFixed(1)} MB; ` +
    `fila=${filas ? JSON.stringify(filas) : "n/d (ADMIN_BEARER_TOKEN não configurado)"}`,
  );

  const publicado = await publicarResultado(resultado);
  if (publicado) console.log(`[${nome}] resultado registrado no histórico do backend.`);
  return { resultado, amostras, sistemaCpu, memoria, filas };
}

function escaparCsv(valor) {
  const texto = String(valor ?? "");
  return /[",\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

async function main() {
  const { cenarios, anexar, saida } = argumentos();
  const definicoes = {
    api: { url: `${BACKEND_URL}/health`, destino: "backend /health" },
    "modulo-ia": { url: `${IA_URL}/readyz`, destino: "módulo IA /readyz" },
  };
  const git = gitInfo();
  const ambiente = `${os.type()} ${os.release()} | ${os.cpus()[0]?.model ?? "CPU"} (${os.availableParallelism?.() ?? os.cpus().length} CPUs) | Node ${process.version}`;
  const cabecalho = [
    "medido_em", "commit", "branch", "ambiente", "cenario", "destino", "repeticao",
    "http_status", "sucesso", "timeout", "latencia_ms", "bytes_transferidos",
    "p95_ms", "p99_ms", "media_ms", "desvio_padrao_ms", "jitter_ms", "perda_percentual",
    "requisicoes_por_segundo", "kilobytes_por_segundo", "cpu_so_percentual",
    "rss_bytes", "heap_usado_bytes", "fila_pendente", "fila_processando", "fila_falha",
  ];
  const linhas = [];

  for (const nome of cenarios) {
    const definicao = definicoes[nome];
    if (!definicao) throw new Error(`Cenário desconhecido "${nome}". Use api e/ou modulo-ia.`);
    const medicao = await executarCenario(nome, definicao);
    const { resultado, amostras, sistemaCpu, memoria, filas } = medicao;
    for (const amostra of amostras) {
      linhas.push([
        resultado.medidoEm, git.commit, git.branch, ambiente, nome, definicao.destino,
        amostra.repeticao, amostra.statusHttp, amostra.sucesso, amostra.timeout,
        amostra.latenciaMs, amostra.bytes, resultado.latenciaMs.p95, resultado.latenciaMs.p99,
        resultado.latenciaMs.media, resultado.desvioPadraoMs, resultado.jitterMs,
        resultado.perdaPercentual, resultado.vazao.requisicoesPorSegundo,
        resultado.vazao.kilobytesPorSegundo, sistemaCpu, memoria.rss, memoria.heapUsed,
        filas?.eventosPedidoPendentes ?? "", filas?.eventosPedidoProcessando ?? "",
        filas?.eventosPedidoFalhos ?? "",
      ].map(escaparCsv).join(","));
    }
  }

  const caminhoCsv = path.resolve(saida);
  mkdirSync(path.dirname(caminhoCsv), { recursive: true });
  const csv = `${cabecalho.join(",")}\n${linhas.join("\n")}\n`;
  if (anexar && existsSync(caminhoCsv)) appendFileSync(caminhoCsv, csv.slice(csv.indexOf("\n") + 1));
  else writeFileSync(caminhoCsv, csv);
  console.log(`Amostras salvas em ${caminhoCsv}.`);
  console.log("Perda é calculada como falhas/timeouts HTTP por requisição; não equivale a perda de pacotes IP.");
}

main().catch((erro) => {
  console.error(erro);
  process.exitCode = 1;
});
