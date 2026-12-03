import {
  consultarColetorMonitoramento,
  registrarResultadoBenchmark,
} from "../src/services/monitoramento.service";

const BENCHMARK_VALIDO = {
  medidoEm: "2026-12-03T16:00:00.000Z",
  cenario: "api",
  destino: "backend /health",
  totalRequisicoes: 4,
  requisicoesBemSucedidas: 3,
  requisicoesFalhas: 1,
  timeouts: 1,
  latenciaMs: { media: 10, minimo: 5, maximo: 20, p95: 20, p99: 20 },
  desvioPadraoMs: 5,
  jitterMs: 7.5,
  vazao: { requisicoesPorSegundo: 80, kilobytesPorSegundo: 4, bytesTransferidos: 2048 },
  perdaPercentual: 25,
};

describe("registro de benchmark de rede", () => {
  test("aceita métricas HTTP agregadas consistentes", () => {
    expect(registrarResultadoBenchmark(BENCHMARK_VALIDO)).toEqual(BENCHMARK_VALIDO);
  });

  test("rejeita quando as contagens não correspondem às tentativas medidas", () => {
    expect(() =>
      registrarResultadoBenchmark({
        ...BENCHMARK_VALIDO,
        requisicoesBemSucedidas: 4,
      }),
    ).toThrow("Contagens de requisição inconsistentes.");
  });

  test("rejeita recurso fora da allowlist do coletor 3 níveis", async () => {
    const resposta = await consultarColetorMonitoramento("../etc/passwd", {});
    expect(resposta.status).toBe(400);
  });
});
