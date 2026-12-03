#!/usr/bin/env node
/**
 * Benchmark reproduzível: consultas do catálogo com cache (HIT) vs. sem cache (BYPASS/MISS).
 *
 * Uso:
 *   # 1. Suba o backend sem cache (CACHE_HABILITADO=false) e rode:
 *   node scripts/benchmark-cache-consultas.mjs --modo sem_cache
 *   # 2. Suba o backend com cache (CACHE_HABILITADO=true, padrão) e rode:
 *   node scripts/benchmark-cache-consultas.mjs --modo com_cache --append
 *
 * Exporta amostras brutas com SHA, ambiente e cabeçalho X-Cache para
 * docs/benchmark_cache_brutas.csv.
 */

import { execSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";

const keepAliveAgent = new http.Agent({ keepAlive: true, maxSockets: 4 });

function httpGet(urlStr) {
  return new Promise((resolve, reject) => {
    const req = http.get(urlStr, { agent: keepAliveAgent }, (res) => {
      res.resume();
      res.on("end", () => {
        resolve({
          status: res.statusCode ?? 0,
          xCache: String(res.headers["x-cache"] ?? "NONE"),
        });
      });
    });
    req.on("error", reject);
  });
}

const args = process.argv.slice(2);
function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return fallback;
  return args[idx + 1];
}

const BACKEND_URL = getArg("--backend-url", "http://127.0.0.1:4000");
const MODO = getArg("--modo", "com_cache");
const WARMUPS = Number(getArg("--warmups", "5"));
const REPEATS = Number(getArg("--repeats", "30"));
const APPEND = args.includes("--append");
const OUT_PATH = path.resolve(
  process.cwd(),
  getArg("--out", "docs/benchmark_cache_brutas.csv")
);

function gitInfo() {
  try {
    const sha = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
    const branch = execSync("git branch --show-current", { encoding: "utf8" }).trim();
    return { sha, branch };
  } catch {
    return { sha: "unknown", branch: "unknown" };
  }
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const median =
    n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const variance =
    n > 1 ? values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1) : 0;
  const stdev = Math.sqrt(variance);
  const p95 = sorted[Math.min(n - 1, Math.ceil(n * 0.95) - 1)];
  return { median, mean, stdev, p95, min: sorted[0], max: sorted[n - 1] };
}

const ENDPOINTS = [
  { nome: "produtos_lista", path: "/produtos?pagina=1&limite=10&ordenar=menor-preco" },
  { nome: "produtos_filtro_tecnica", path: "/produtos?tecnica=Cer%C3%A2mica&disponivel=true" },
  { nome: "produto_detalhe", path: "/produtos/2001" },
  { nome: "catalogo_categorias", path: "/categorias" },
  { nome: "catalogo_tecnicas", path: "/tecnicas" },
  { nome: "catalogo_indicadores", path: "/indicadores" },
];

async function medirEndpoint(ep) {
  const url = `${BACKEND_URL}${ep.path}`;

  for (let i = 0; i < WARMUPS; i++) {
    await httpGet(url);
  }

  const amostras = [];
  for (let rep = 1; rep <= REPEATS; rep++) {
    const t0 = performance.now();
    const res = await httpGet(url);
    const elapsedMs = performance.now() - t0;
    amostras.push({
      repetition: rep,
      httpStatus: res.status,
      xCache: res.xCache,
      elapsedMs,
    });
  }

  const tempos = amostras.map((a) => a.elapsedMs);
  const s = stats(tempos);
  const okCount = amostras.filter((a) => a.httpStatus === 200).length;
  const hitCount = amostras.filter((a) => a.xCache === "HIT").length;
  const throughput = 1000 / s.median;

  console.log(
    `${MODO.padEnd(10)} | ${ep.nome.padEnd(24)} | 200=${okCount}/${REPEATS} | HIT=${hitCount}/${REPEATS} | mediana=${s.median.toFixed(3)} ms | media=${s.mean.toFixed(3)} +/- ${s.stdev.toFixed(3)} ms | P95=${s.p95.toFixed(3)} ms | ${throughput.toFixed(1)} req/s`
  );

  return { endpoint: ep.nome, amostras, stats: s };
}

async function main() {
  const { sha, branch } = gitInfo();
  const cpu = os.cpus()[0]?.model ?? "unknown";
  const envStr = `${os.type()} ${os.release()} | ${cpu} (${os.cpus().length} CPUs) | Node ${process.version}`;
  const timestamp = new Date().toISOString();

  console.log(`=== Benchmark de Cache e Consultas (${MODO}) ===`);
  console.log(`SHA: ${sha} | Branch: ${branch}`);
  console.log(`Ambiente: ${envStr}`);
  console.log(`Protocolo: warmups=${WARMUPS} | repeats=${REPEATS} | URL=${BACKEND_URL}\n`);

  const header =
    "timestamp_utc,git_sha,branch,environment,modo,endpoint,repetition,http_status,x_cache,elapsed_ms,median_ms,mean_ms,stdev_ms,p95_ms\n";
  if (!APPEND) {
    writeFileSync(OUT_PATH, header, "utf8");
  }

  const linhas = [];
  for (const ep of ENDPOINTS) {
    const r = await medirEndpoint(ep);
    for (const a of r.amostras) {
      linhas.push(
        [
          timestamp,
          sha,
          branch,
          `"${envStr.replace(/"/g, '""')}"`,
          MODO,
          r.endpoint,
          a.repetition,
          a.httpStatus,
          a.xCache,
          a.elapsedMs.toFixed(6),
          r.stats.median.toFixed(6),
          r.stats.mean.toFixed(6),
          r.stats.stdev.toFixed(6),
          r.stats.p95.toFixed(6),
        ].join(",")
      );
    }
  }

  appendFileSync(OUT_PATH, linhas.join("\n") + "\n", "utf8");
  keepAliveAgent.destroy();
  console.log(`\nCSV gravado em: ${OUT_PATH} (${linhas.length} amostras)`);
}

main().catch((erro) => {
  console.error("Falha no benchmark:", erro);
  process.exit(1);
});
