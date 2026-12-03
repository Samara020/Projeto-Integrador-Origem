import type { Metadata } from "next";
import MonitoramentoRedeAdmin from "@/components/admin/MonitoramentoRedeAdmin";

export const metadata: Metadata = {
  title: "Monitoramento | Painel administrativo",
  description: "Acompanhe latência, vazão, falhas HTTP, jitter, serviços e filas.",
};

export default function PaginaMonitoramentoAdmin() {
  return <MonitoramentoRedeAdmin />;
}
