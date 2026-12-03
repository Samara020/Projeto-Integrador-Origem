import { http } from "@/lib/http";
import type { TelemetriaRede } from "@/types";

export const monitoramentoService = {
  rede(sinal?: AbortSignal): Promise<TelemetriaRede> {
    return http<TelemetriaRede>("/admin/monitoramento/rede", { sinal });
  },
};
