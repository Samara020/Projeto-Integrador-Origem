import { http } from "@/lib/http";
import type {
  AlgoritmoOrdenacaoMonitor,
  DadosContainersColetor,
  DadosEventosColetor,
  DadosHardwareColetor,
  DadosServicosColetor,
  ModoBuscaMonitor,
  RespostaColetor,
  ResumoColetor,
  TelemetriaRede,
} from "@/types";

export type FiltrosHardwareMonitor = {
  ordenar?: "rss" | "threads" | "nome" | "pid";
  algoritmo?: AlgoritmoOrdenacaoMonitor;
  busca?: string;
  modoBusca?: ModoBuscaMonitor;
};

export type FiltrosContainersMonitor = {
  ordenar?: "memoria" | "cpu" | "nome" | "reinicios";
  algoritmo?: AlgoritmoOrdenacaoMonitor;
  busca?: string;
};

export type FiltrosEventosMonitor = {
  severidade?: "TODOS" | "CRITICO" | "ALERTA" | "INFO";
  busca?: string;
};

function comQuery(
  caminho: string,
  params: Record<string, string | undefined>,
): string {
  const qs = new URLSearchParams();
  for (const [chave, valor] of Object.entries(params)) {
    if (valor && valor.trim() !== "") {
      qs.set(chave, valor.trim());
    }
  }
  const serializado = qs.toString();
  return serializado ? `${caminho}?${serializado}` : caminho;
}

export const monitoramentoService = {
  rede(sinal?: AbortSignal): Promise<TelemetriaRede> {
    return http<TelemetriaRede>("/admin/monitoramento/rede", { sinal });
  },

  resumoColetor(sinal?: AbortSignal): Promise<RespostaColetor<ResumoColetor>> {
    return http<RespostaColetor<ResumoColetor>>(
      "/admin/monitoramento/coletor/resumo",
      { sinal },
    );
  },

  hardware(
    filtros: FiltrosHardwareMonitor = {},
    sinal?: AbortSignal,
  ): Promise<RespostaColetor<DadosHardwareColetor>> {
    return http<RespostaColetor<DadosHardwareColetor>>(
      comQuery("/admin/monitoramento/coletor/hardware", {
        ordenar: filtros.ordenar,
        algoritmo: filtros.algoritmo,
        busca: filtros.busca,
        modoBusca: filtros.modoBusca,
      }),
      { sinal },
    );
  },

  containers(
    filtros: FiltrosContainersMonitor = {},
    sinal?: AbortSignal,
  ): Promise<RespostaColetor<DadosContainersColetor>> {
    return http<RespostaColetor<DadosContainersColetor>>(
      comQuery("/admin/monitoramento/coletor/containers", {
        ordenar: filtros.ordenar,
        algoritmo: filtros.algoritmo,
        busca: filtros.busca,
      }),
      { sinal },
    );
  },

  servicos(sinal?: AbortSignal): Promise<RespostaColetor<DadosServicosColetor>> {
    return http<RespostaColetor<DadosServicosColetor>>(
      "/admin/monitoramento/coletor/servicos",
      { sinal },
    );
  },

  eventos(
    filtros: FiltrosEventosMonitor = {},
    sinal?: AbortSignal,
  ): Promise<RespostaColetor<DadosEventosColetor>> {
    return http<RespostaColetor<DadosEventosColetor>>(
      comQuery("/admin/monitoramento/coletor/eventos", {
        severidade: filtros.severidade,
        busca: filtros.busca,
      }),
      { sinal },
    );
  },
};
