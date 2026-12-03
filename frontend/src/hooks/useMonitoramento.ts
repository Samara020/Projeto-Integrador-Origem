"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/http";
import {
  monitoramentoService,
  type FiltrosContainersMonitor,
  type FiltrosEventosMonitor,
  type FiltrosHardwareMonitor,
} from "@/services/monitoramento";
import type {
  DadosContainersColetor,
  DadosEventosColetor,
  DadosHardwareColetor,
  DadosServicosColetor,
  ResumoColetor,
  TelemetriaRede,
} from "@/types";

const INTERVALO_REDE_MS = 15_000;
const INTERVALO_COLETOR_MS = 5_000;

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
    const timer = window.setInterval(atualizarRef.current, INTERVALO_REDE_MS);

    return () => {
      ativa = false;
      controle.abort();
      window.clearInterval(timer);
    };
  }, []);

  return { dados, erro, carregando, recarregar };
}

export type DadosTresNiveis = {
  resumo: ResumoColetor | null;
  hardware: DadosHardwareColetor | null;
  containers: DadosContainersColetor | null;
  servicos: DadosServicosColetor | null;
  eventos: DadosEventosColetor | null;
};

export function useMonitoramentoTresNiveis(
  filtrosHw: FiltrosHardwareMonitor,
  filtrosContainers: FiltrosContainersMonitor,
  filtrosEventos: FiltrosEventosMonitor,
) {
  const [dados, setDados] = useState<DadosTresNiveis>({
    resumo: null,
    hardware: null,
    containers: null,
    servicos: null,
    eventos: null,
  });
  const [erro, setErro] = useState<ApiError | null>(null);
  const [carregando, setCarregando] = useState(true);
  const atualizarRef = useRef<() => void>(() => undefined);

  const recarregar = useCallback(() => atualizarRef.current(), []);

  const hwOrdenar = filtrosHw.ordenar;
  const hwAlgoritmo = filtrosHw.algoritmo;
  const hwBusca = filtrosHw.busca;
  const hwModoBusca = filtrosHw.modoBusca;
  const cntOrdenar = filtrosContainers.ordenar;
  const cntAlgoritmo = filtrosContainers.algoritmo;
  const cntBusca = filtrosContainers.busca;
  const evSeveridade = filtrosEventos.severidade;
  const evBusca = filtrosEventos.busca;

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
        const [resumo, hardware, containers, servicos, eventos] = await Promise.all([
          monitoramentoService.resumoColetor(controle.signal),
          monitoramentoService.hardware(
            {
              ordenar: hwOrdenar,
              algoritmo: hwAlgoritmo,
              busca: hwBusca,
              modoBusca: hwModoBusca,
            },
            controle.signal,
          ),
          monitoramentoService.containers(
            {
              ordenar: cntOrdenar,
              algoritmo: cntAlgoritmo,
              busca: cntBusca,
            },
            controle.signal,
          ),
          monitoramentoService.servicos(controle.signal),
          monitoramentoService.eventos(
            { severidade: evSeveridade, busca: evBusca },
            controle.signal,
          ),
        ]);

        if (!ativa) return;
        jaCarregou = true;
        setDados({
          resumo: resumo.dados ?? null,
          hardware: hardware.dados ?? null,
          containers: containers.dados ?? null,
          servicos: servicos.dados ?? null,
          eventos: eventos.dados ?? null,
        });
        setErro(null);
      } catch (causa) {
        if (!ativa || controle.signal.aborted) return;
        setErro(
          causa instanceof ApiError
            ? causa
            : new ApiError(
                503,
                "Coletor concorrente indisponível. Verifique se o container monitor-coletor está ativo.",
              ),
        );
      } finally {
        buscando = false;
        if (ativa) setCarregando(false);
      }
    };

    atualizarRef.current = () => void atualizar();
    void atualizar();
    const timer = window.setInterval(atualizarRef.current, INTERVALO_COLETOR_MS);

    return () => {
      ativa = false;
      controle.abort();
      window.clearInterval(timer);
    };
  }, [
    hwOrdenar,
    hwAlgoritmo,
    hwBusca,
    hwModoBusca,
    cntOrdenar,
    cntAlgoritmo,
    cntBusca,
    evSeveridade,
    evBusca,
  ]);

  return { dados, erro, carregando, recarregar };
}
