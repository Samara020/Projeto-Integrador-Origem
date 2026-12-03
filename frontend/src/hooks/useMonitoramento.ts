"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/http";
import { monitoramentoService } from "@/services/monitoramento";
import type { TelemetriaRede } from "@/types";

const INTERVALO_ATUALIZACAO_MS = 15_000;

export function useMonitoramentoRede() {
  const [dados, setDados] = useState<TelemetriaRede | null>(null);
  const [erro, setErro] = useState<ApiError | null>(null);
  const [carregando, setCarregando] = useState(true);
  const atualizarRef = useRef<() => void>(() => undefined);

  const recarregar = useCallback(() => atualizarRef.current(), []);

  useEffect(() => {
    let ativa = true;
    let buscando = false;
    let jaCarregou = false;
    const controle = new AbortController();

    const atualizar = async () => {
      if (buscando || !ativa) return;
      buscando = true;
      if (!jaCarregou) setCarregando(true);
      try {
        const telemetria = await monitoramentoService.rede(controle.signal);
        if (!ativa) return;
        jaCarregou = true;
        setDados(telemetria);
        setErro(null);
      } catch (causa) {
        if (!ativa || controle.signal.aborted) return;
        setErro(
          causa instanceof ApiError
            ? causa
            : new ApiError(0, "Não foi possível carregar a telemetria."),
        );
      } finally {
        buscando = false;
        if (ativa) setCarregando(false);
      }
    };

    atualizarRef.current = () => void atualizar();
    void atualizar();
    const timer = window.setInterval(atualizarRef.current, INTERVALO_ATUALIZACAO_MS);

    return () => {
      ativa = false;
      controle.abort();
      window.clearInterval(timer);
    };
  }, []);

  return { dados, erro, carregando, recarregar };
}
