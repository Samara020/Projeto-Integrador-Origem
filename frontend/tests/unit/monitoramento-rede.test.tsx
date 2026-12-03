import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MonitoramentoRedeAdmin from "@/components/admin/MonitoramentoRedeAdmin";
import { useMonitoramentoRede } from "@/hooks/useMonitoramento";
import type { TelemetriaRede } from "@/types";

jest.mock("@/hooks/useMonitoramento", () => ({
  useMonitoramentoRede: jest.fn(),
}));

const mockedUseMonitoramento = useMonitoramentoRede as jest.Mock;

const TELEMETRIA: TelemetriaRede = {
  coletadoEm: "2026-12-03T16:00:00.000Z",
  servicos: {
    api: { status: "operacional" },
    postgres: { status: "operacional", erro: null },
    moduloIa: { status: "indisponivel", latenciaMs: 1500, httpStatus: 503 },
  },
  sistema: {
    cpuSistemaPercentual: 18.5,
    intervaloCpuMs: 15000,
    memoria: {
      rssBytes: 128 * 1024 * 1024,
      heapUsadoBytes: 32 * 1024 * 1024,
      heapTotalBytes: 64 * 1024 * 1024,
      memoriaSistemaTotalBytes: 8 * 1024 * 1024 * 1024,
      memoriaSistemaLivreBytes: 4 * 1024 * 1024 * 1024,
      uptimeSegundos: 7200,
    },
  },
  filas: {
    eventosPedidoPendentes: 2,
    eventosPedidoProcessando: 1,
    eventosPedidoFalhos: 0,
  },
  historico: [
    {
      medidoEm: "2026-12-03T15:59:00.000Z",
      cenario: "api",
      destino: "backend /health",
      totalRequisicoes: 8,
      requisicoesBemSucedidas: 7,
      requisicoesFalhas: 1,
      timeouts: 1,
      latenciaMs: { media: 42, minimo: 5, maximo: 700, p95: 600, p99: 700 },
      desvioPadraoMs: 21,
      jitterMs: 140,
      vazao: { requisicoesPorSegundo: 80, kilobytesPorSegundo: 12.5, bytesTransferidos: 16000 },
      perdaPercentual: 12.5,
    },
  ],
};

const textoDe = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

beforeEach(() => {
  mockedUseMonitoramento.mockReset();
});

describe("Monitoramento de rede do painel administrador", () => {
  test("exibe os estados reais de rede, recursos, filas, serviços e alerta de degradação", () => {
    mockedUseMonitoramento.mockReturnValue({
      dados: TELEMETRIA,
      erro: null,
      carregando: false,
      recarregar: jest.fn(),
    });

    const texto = textoDe(renderToStaticMarkup(<MonitoramentoRedeAdmin />));

    expect(texto).toContain("Latência média");
    expect(texto).toContain("42.00 ms");
    expect(texto).toContain("P95 600.00 ms");
    expect(texto).toContain("P99 700.00 ms");
    expect(texto).toContain("80.0 req/s");
    expect(texto).toContain("12.50%");
    expect(texto).toContain("Jitter médio absoluto");
    expect(texto).toContain("desvio-padrão 21.00 ms");
    expect(texto).toContain("18.5%");
    expect(texto).toContain("128.0 MB");
    expect(texto).toContain("Fila durável de pedidos");
    expect(texto).toContain("Módulo de IA");
    expect(texto).toContain("Degradação detectada");
    expect(texto).toContain("não captura pacotes IP");
  });

  test("mostra skeleton durante a primeira leitura", () => {
    mockedUseMonitoramento.mockReturnValue({
      dados: null,
      erro: null,
      carregando: true,
      recarregar: jest.fn(),
    });

    const html = renderToStaticMarkup(<MonitoramentoRedeAdmin />);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Carregando telemetria");
  });
});
