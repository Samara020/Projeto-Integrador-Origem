import type { Metadata } from "next";
import PainelMonitoramentoTresNiveis from "@/components/admin/PainelMonitoramentoTresNiveis";

export const metadata: Metadata = {
  title: "Monitoramento em 3 Níveis | Painel administrativo",
  description:
    "Acompanhe hardware/SO, containers (OOMKilled e limites), serviços, linha do tempo de eventos e benchmarks de rede.",
};

export default function PaginaMonitoramentoAdmin() {
  return <PainelMonitoramentoTresNiveis />;
}
