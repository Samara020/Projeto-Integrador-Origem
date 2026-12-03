import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PainelMonitoramentoTresNiveis from "@/components/admin/PainelMonitoramentoTresNiveis";
import { useMonitoramentoTresNiveis } from "@/hooks/useMonitoramento";
import type { DadosTresNiveis } from "@/hooks/useMonitoramento";

jest.mock("@/hooks/useMonitoramento", () => ({
  useMonitoramentoTresNiveis: jest.fn(),
  useMonitoramentoRede: jest.fn(() => ({
    dados: null,
    erro: null,
    carregando: true,
    recarregar: jest.fn(),
  })),
}));

const mockedUseTresNiveis = useMonitoramentoTresNiveis as jest.Mock;

const DADOS_MOCK: DadosTresNiveis = {
  resumo: {
    status: "operacional",
    coletadoEm: "2026-12-03T19:00:00Z",
    uptimeColetorSegundos: 365,
    threadsColetor: 4,
    bufferCircular: {
      ocupacao: 2,
      capacidade: 128,
      publicados: 150,
      consumidos: 148,
      descartes: 0,
    },
    hardware: {
      cpuTotalPercentual: 34.5,
      memoriaUsoPercentual: 62.0,
      discoUsoPercentual: 48.0,
      totalProcessos: 42,
      totalThreads: 118,
    },
    containers: { total: 5, oomKilled: 1 },
    servicos: { operacionais: 4, total: 4 },
    eventosRegistrados: 3,
  },
  hardware: {
    coletadoEm: "2026-12-03T19:00:00Z",
    cpuTotalPercentual: 34.5,
    cpuPorNucleo: [
      { nome: "cpu0", usoPercentual: 40.2 },
      { nome: "cpu1", usoPercentual: 28.8 },
    ],
    memoria: {
      totalKb: 2048 * 1024,
      usadaKb: 1269 * 1024,
      disponivelKb: 779 * 1024,
      usoPercentual: 62.0,
      swapTotalKb: 1024 * 1024,
      swapLivreKb: 1024 * 1024,
    },
    disco: {
      totalBytes: 20 * 1024 * 1024 * 1024,
      usadoBytes: 9.6 * 1024 * 1024 * 1024,
      livreBytes: 10.4 * 1024 * 1024 * 1024,
      usoPercentual: 48.0,
    },
    loadAverage: { m1: 0.42, m5: 0.35, m15: 0.28 },
    uptimeSegundos: 7200,
    totalProcessos: 42,
    totalThreads: 118,
    aed: {
      algoritmoOrdenacao: "merge",
      campoOrdenacao: "rss",
      comparacoesOrdenacao: 185,
      trocasOrdenacao: 120,
      modoBusca: "binaria",
      comparacoesBusca: 5,
    },
    historico: [],
    processos: [
      { pid: 101, nome: "node", estado: "S", rssKb: 145000, threads: 11 },
      { pid: 102, nome: "postgres", estado: "S", rssKb: 92000, threads: 6 },
    ],
  },
  containers: {
    coletadoEm: "2026-12-03T19:00:00Z",
    dockerDisponivel: true,
    resumo: { total: 2, emExecucao: 1, oomKilled: 1, reiniciosTotais: 2 },
    aed: { algoritmoOrdenacao: "quick", comparacoesOrdenacao: 3, trocasOrdenacao: 1 },
    containers: [
      {
        id: "abc123456789",
        nome: "origem-backend",
        imagem: "origem-backend:latest",
        status: "running",
        cpuPercentual: 8.4,
        memoriaUsoBytes: 150 * 1024 * 1024,
        memoriaLimiteBytes: 512 * 1024 * 1024,
        memoriaPercentual: 29.3,
        reinicios: 0,
        oomKilled: false,
      },
      {
        id: "def987654321",
        nome: "origem-demo-oom",
        imagem: "origem-demo-oom:latest",
        status: "exited",
        cpuPercentual: 0,
        memoriaUsoBytes: 32 * 1024 * 1024,
        memoriaLimiteBytes: 32 * 1024 * 1024,
        memoriaPercentual: 100,
        reinicios: 2,
        oomKilled: true,
      },
    ],
  },
  servicos: {
    coletadoEm: "2026-12-03T19:00:00Z",
    servicos: [
      {
        nome: "backend",
        url: "http://backend:4000/health",
        status: "operacional",
        httpStatus: 200,
        tempoRespostaMs: 3.2,
        tempoNoArSegundos: 600,
        verificacoes: 120,
        falhas: 0,
        ultimaVerificacao: "2026-12-03T19:00:00Z",
      },
    ],
  },
  eventos: {
    coletadoEm: "2026-12-03T19:00:00Z",
    eventos: [
      {
        id: 1,
        ocorridoEm: "2026-12-03T18:59:50Z",
        nivel: "container",
        severidade: "CRITICO",
        origem: "origem-demo-oom",
        mensagem: "Container encerrado por OOMKilled (limite de memoria excedido).",
      },
    ],
  },
};

const textoDe = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

beforeEach(() => {
  mockedUseTresNiveis.mockReset();
  mockedUseTresNiveis.mockReturnValue({
    dados: DADOS_MOCK,
    erro: null,
    carregando: false,
    recarregar: jest.fn(),
  });
});

describe("Painel de monitoramento em 3 níveis", () => {
  test("renderiza Nível 1 (Hardware/SO) com CPU por núcleo, buffer FilaCircular e métricas AED", () => {
    const texto = textoDe(renderToStaticMarkup(<PainelMonitoramentoTresNiveis abaInicial="hardware" />));
    expect(texto).toContain("Monitoramento em 3 Níveis");
    expect(texto).toContain("FilaCircular: 2/128");
    expect(texto).toContain("cpu0");
    expect(texto).toContain("40.2%");
    expect(texto).toContain("merge");
    expect(texto).toContain("185 comparações");
    expect(texto).toContain("node");
    expect(texto).toContain("Alerta de memória / OOM Killer detectado");
  });

  test("renderiza Nível 2 (Containers) destacando OOMKilled e limites de memória", () => {
    const texto = textoDe(renderToStaticMarkup(<PainelMonitoramentoTresNiveis abaInicial="containers" />));
    expect(texto).toContain("origem-backend");
    expect(texto).toContain("origem-demo-oom");
    expect(texto).toContain("OOMKilled");
    expect(texto).toContain("512.0 MB");
  });

  test("renderiza Nível 3 (Serviços e Linha do Tempo de Eventos)", () => {
    const texto = textoDe(renderToStaticMarkup(<PainelMonitoramentoTresNiveis abaInicial="servicos" />));
    expect(texto).toContain("backend");
    expect(texto).toContain("3.2 ms");
    expect(texto).toContain("Linha do tempo de eventos e alertas");
    expect(texto).toContain("Container encerrado por OOMKilled");
  });
});
