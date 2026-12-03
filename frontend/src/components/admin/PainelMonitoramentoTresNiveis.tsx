"use client";

import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Box,
  Cpu,
  HardDrive,
  HeartPulse,
  Layers,
  MemoryStick,
  RefreshCw,
  Search,
  Server,
} from "lucide-react";
import MonitoramentoRedeAdmin from "@/components/admin/MonitoramentoRedeAdmin";
import { EstadoErro } from "@/components/ui/EstadoErro";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { useMonitoramentoTresNiveis } from "@/hooks/useMonitoramento";
import type { AlgoritmoOrdenacaoMonitor, ModoBuscaMonitor } from "@/types";

type AbaMonitor = "hardware" | "containers" | "servicos" | "rede";

function formatarBytes(bytes: number | undefined): string {
  if (bytes === undefined || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatarKb(kb: number | undefined): string {
  return formatarBytes((kb ?? 0) * 1024);
}

function formatarUptime(segundos: number | undefined): string {
  const total = Math.max(0, Math.floor(segundos ?? 0));
  const dias = Math.floor(total / 86400);
  const horas = Math.floor((total % 86400) / 3600);
  const minutos = Math.floor((total % 3600) / 60);
  const segs = total % 60;
  if (dias > 0) return `${dias}d ${horas}h ${minutos}m`;
  if (horas > 0) return `${horas}h ${minutos}m ${segs}s`;
  if (minutos > 0) return `${minutos}m ${segs}s`;
  return `${segs}s`;
}

function BarraProgresso({
  valor,
  alerta = false,
  critico = false,
  rotulo,
}: {
  valor: number;
  alerta?: boolean;
  critico?: boolean;
  rotulo: string;
}) {
  const limitado = Math.max(0, Math.min(100, valor));
  const cor = critico
    ? "bg-erro"
    : alerta
      ? "bg-aviso"
      : "bg-terracota";

  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-superficie-2"
      role="progressbar"
      aria-label={rotulo}
      aria-valuenow={Math.round(limitado)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={`h-full rounded-full ${cor}`} style={{ width: `${limitado}%` }} />
    </div>
  );
}

function CartaoMetrica({
  titulo,
  valor,
  detalhe,
  icone: Icone,
  destaqueErro = false,
}: {
  titulo: string;
  valor: string;
  detalhe: string;
  icone: typeof Activity;
  destaqueErro?: boolean;
}) {
  return (
    <article
      className={`flex min-h-32 flex-col gap-2 rounded-raio border p-4 shadow-card ${
        destaqueErro ? "border-erro bg-superficie" : "border-borda bg-superficie"
      }`}
    >
      <h2 className="flex items-center gap-2 text-apoio font-semibold text-tinta-2">
        <Icone
          className={`size-4 ${destaqueErro ? "text-erro" : "text-terracota"}`}
          aria-hidden="true"
        />
        {titulo}
      </h2>
      <p
        className={`font-titulo text-h2 font-bold tabular-nums ${
          destaqueErro ? "text-erro" : "text-tinta"
        }`}
      >
        {valor}
      </p>
      <p className="text-legenda text-tinta-3">{detalhe}</p>
    </article>
  );
}

export default function PainelMonitoramentoTresNiveis({
  abaInicial = "hardware",
}: {
  abaInicial?: AbaMonitor;
}) {
  const [aba, setAba] = useState<AbaMonitor>(abaInicial);

  // Controles de AED no Nivel 1 (ordenacao e busca)
  const [hwOrdenar, setHwOrdenar] = useState<"rss" | "threads" | "nome" | "pid">("rss");
  const [hwAlgoritmo, setHwAlgoritmo] = useState<AlgoritmoOrdenacaoMonitor>("merge");
  const [hwBusca, setHwBusca] = useState("");
  const [hwModoBusca, setHwModoBusca] = useState<ModoBuscaMonitor>("sequencial");

  // Controles de AED no Nivel 2 (containers)
  const [cntOrdenar, setCntOrdenar] = useState<"memoria" | "cpu" | "nome" | "reinicios">("memoria");
  const [cntAlgoritmo, setCntAlgoritmo] = useState<AlgoritmoOrdenacaoMonitor>("quick");
  const [cntBusca, setCntBusca] = useState("");

  // Controles no Nivel 3 (linha do tempo de eventos)
  const [evSeveridade, setEvSeveridade] = useState<"TODOS" | "CRITICO" | "ALERTA" | "INFO">("TODOS");
  const [evBusca, setEvBusca] = useState("");

  const consulta = useMonitoramentoTresNiveis(
    {
      ordenar: hwOrdenar,
      algoritmo: hwAlgoritmo,
      busca: hwBusca,
      modoBusca: hwModoBusca,
    },
    {
      ordenar: cntOrdenar,
      algoritmo: cntAlgoritmo,
      busca: cntBusca,
    },
    {
      severidade: evSeveridade,
      busca: evBusca,
    },
  );

  const { resumo, hardware, containers, servicos, eventos } = consulta.dados;
  const temOom = (containers?.resumo.oomKilled ?? 0) > 0;
  const memHostAlta = (hardware?.memoria.usoPercentual ?? 0) >= 80;
  const containerMemAlta =
    containers?.containers.some(
      (c) => c.memoriaLimiteBytes > 0 && c.memoriaPercentual >= 80,
    ) ?? false;

  const abas: { id: AbaMonitor; titulo: string; icone: typeof Cpu }[] = [
    { id: "hardware", titulo: "Nível 1 · Hardware / SO", icone: Cpu },
    { id: "containers", titulo: "Nível 2 · Containers", icone: Box },
    { id: "servicos", titulo: "Nível 3 · Serviços e Eventos", icone: HeartPulse },
    { id: "rede", titulo: "Rede e Benchmark", icone: Activity },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-titulo text-h1 font-bold text-tinta">
            Monitoramento em 3 Níveis
          </h1>
          <p className="text-apoio text-tinta-2">
            Coletor concorrente C++ com threads, buffer circular sincronizado, ordenação e busca próprias.
          </p>
        </div>

        <button
          type="button"
          onClick={consulta.recarregar}
          className="inline-flex min-h-11 items-center gap-2 rounded-raio border border-borda-forte bg-superficie px-4 text-apoio font-semibold text-tinta-2 hover:border-terracota hover:text-terracota"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Atualizar coleta
        </button>
      </header>

      {/* Faixa de status do coletor concorrente */}
      {resumo && (
        <section
          aria-label="Status do coletor concorrente"
          className="flex flex-wrap items-center justify-between gap-3 rounded-raio border border-borda bg-areia px-4 py-3 text-legenda text-tinta"
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <Layers className="size-4 text-terracota" aria-hidden="true" />
            Coletor C++ ativo ({resumo.threadsColetor} threads) · Uptime{" "}
            <strong className="tabular-nums">{formatarUptime(resumo.uptimeColetorSegundos)}</strong>
          </span>
          <span className="tabular-nums text-tinta-2">
            FilaCircular: {resumo.bufferCircular.ocupacao}/{resumo.bufferCircular.capacidade} ·
            Publicados: {resumo.bufferCircular.publicados} · Consumidos:{" "}
            {resumo.bufferCircular.consumidos} · Eventos: {resumo.eventosRegistrados}
          </span>
        </section>
      )}

      {/* Alertas globais de memoria / OOM Killer */}
      {(temOom || memHostAlta || containerMemAlta) && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-raio border border-erro bg-superficie p-4 text-apoio text-erro"
        >
          <AlertTriangle className="mt-1 size-5 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <strong className="font-bold">Alerta de memória / OOM Killer detectado</strong>
            <p className="text-tinta-2">
              {temOom && "Um ou mais containers foram encerrados por OOMKilled. "}
              {memHostAlta &&
                `Memória do host em ${hardware?.memoria.usoPercentual.toFixed(1)}%. `}
              {containerMemAlta &&
                "Há container acima de 80% do limite de memória configurado."}
            </p>
          </div>
        </div>
      )}

      {/* Navegacao entre os 3 niveis + rede */}
      <nav aria-label="Níveis de monitoramento" className="flex flex-wrap gap-2 border-b border-borda pb-3">
        {abas.map((item) => {
          const ativa = aba === item.id;
          const Icone = item.icone;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setAba(item.id)}
              aria-pressed={ativa}
              className={`inline-flex min-h-11 items-center gap-2 rounded-raio px-4 text-apoio font-semibold transition-colors ${
                ativa
                  ? "bg-terracota text-superficie"
                  : "border border-borda bg-superficie text-tinta-2 hover:border-terracota hover:text-terracota"
              }`}
            >
              <Icone className="size-4" aria-hidden="true" />
              {item.titulo}
            </button>
          );
        })}
      </nav>

      {/* Aba de Rede & Benchmark (existente) */}
      {aba === "rede" ? (
        <MonitoramentoRedeAdmin />
      ) : consulta.carregando && !hardware && !containers && !servicos ? (
        <div className="flex flex-col gap-4" aria-label="Carregando coletor em 3 níveis" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Esqueleto key={i} className="h-32" />
            ))}
          </div>
          <Esqueleto className="h-64" />
        </div>
      ) : consulta.erro && !hardware && !containers && !servicos ? (
        <EstadoErro
          mensagem={consulta.erro.message}
          aoTentarDeNovo={consulta.recarregar}
        />
      ) : (
        <>
          {/* NIVEL 1: HARDWARE / SO */}
          {aba === "hardware" && hardware && (
            <div className="flex flex-col gap-6">
              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores de Hardware e SO">
                <CartaoMetrica
                  titulo="CPU total"
                  valor={`${hardware.cpuTotalPercentual.toFixed(1)}%`}
                  detalhe={`${hardware.cpuPorNucleo.length} núcleo(s) · Load ${hardware.loadAverage.m1.toFixed(2)} / ${hardware.loadAverage.m5.toFixed(2)} / ${hardware.loadAverage.m15.toFixed(2)}`}
                  icone={Cpu}
                />
                <CartaoMetrica
                  titulo="Memória RAM"
                  valor={`${hardware.memoria.usoPercentual.toFixed(1)}%`}
                  detalhe={`${formatarKb(hardware.memoria.usadaKb)} usada de ${formatarKb(hardware.memoria.totalKb)}`}
                  icone={MemoryStick}
                  destaqueErro={memHostAlta}
                />
                <CartaoMetrica
                  titulo="Disco"
                  valor={`${hardware.disco.usoPercentual.toFixed(1)}%`}
                  detalhe={`${formatarBytes(hardware.disco.usadoBytes)} de ${formatarBytes(hardware.disco.totalBytes)}`}
                  icone={HardDrive}
                />
                <CartaoMetrica
                  titulo="Processos e Threads"
                  valor={`${hardware.totalProcessos} / ${hardware.totalThreads}`}
                  detalhe={`Uptime do SO: ${formatarUptime(hardware.uptimeSegundos)}`}
                  icone={Server}
                />
              </section>

              {/* CPU por nucleo */}
              <section className="flex flex-col gap-3 rounded-raio border border-borda bg-superficie p-4 shadow-card">
                <h2 className="font-titulo text-h2 font-bold text-tinta">CPU por núcleo</h2>
                {hardware.cpuPorNucleo.length === 0 ? (
                  <p className="text-apoio text-tinta-3">Aguardando primeira leitura de /proc/stat.</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {hardware.cpuPorNucleo.map((nucleo) => (
                      <div key={nucleo.nome} className="flex flex-col gap-1 rounded-raio border border-borda p-3">
                        <div className="flex items-center justify-between text-apoio">
                          <span className="font-semibold text-tinta">{nucleo.nome}</span>
                          <span className="font-bold tabular-nums text-tinta">
                            {nucleo.usoPercentual.toFixed(1)}%
                          </span>
                        </div>
                        <BarraProgresso
                          valor={nucleo.usoPercentual}
                          alerta={nucleo.usoPercentual >= 75}
                          critico={nucleo.usoPercentual >= 90}
                          rotulo={`Uso de ${nucleo.nome}`}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Tabela de processos e threads com ordenacao e busca AED */}
              <section className="flex flex-col gap-4 rounded-raio border border-borda bg-superficie p-4 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-titulo text-h2 font-bold text-tinta">
                      Processos e threads (AED ao vivo)
                    </h2>
                    <p className="text-legenda text-tinta-3 tabular-nums">
                      Ordenação: <strong>{hardware.aed.algoritmoOrdenacao}</strong> ({hardware.aed.comparacoesOrdenacao} comparações, {hardware.aed.trocasOrdenacao} trocas)
                      {hardware.aed.modoBusca !== "nenhum" &&
                        ` · Busca ${hardware.aed.modoBusca}: ${hardware.aed.comparacoesBusca} comparações`}
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="flex flex-col gap-1 text-legenda font-semibold text-tinta-2">
                    Algoritmo de ordenação
                    <select
                      value={hwAlgoritmo}
                      onChange={(e) => setHwAlgoritmo(e.target.value as AlgoritmoOrdenacaoMonitor)}
                      className="h-11 rounded-raio border border-borda bg-superficie px-3 text-apoio text-tinta"
                    >
                      <option value="merge">Merge Sort — O(n log n)</option>
                      <option value="quick">Quick Sort — O(n log n)</option>
                      <option value="insertion">Insertion Sort — O(n²)</option>
                      <option value="selection">Selection Sort — O(n²)</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-legenda font-semibold text-tinta-2">
                    Ordenar por
                    <select
                      value={hwOrdenar}
                      onChange={(e) =>
                        setHwOrdenar(e.target.value as "rss" | "threads" | "nome" | "pid")
                      }
                      className="h-11 rounded-raio border border-borda bg-superficie px-3 text-apoio text-tinta"
                    >
                      <option value="rss">Memória RSS</option>
                      <option value="threads">Quantidade de threads</option>
                      <option value="nome">Nome do processo</option>
                      <option value="pid">PID</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-legenda font-semibold text-tinta-2">
                    Algoritmo de busca
                    <select
                      value={hwModoBusca}
                      onChange={(e) => setHwModoBusca(e.target.value as ModoBuscaMonitor)}
                      className="h-11 rounded-raio border border-borda bg-superficie px-3 text-apoio text-tinta"
                    >
                      <option value="sequencial">Busca sequencial — O(n)</option>
                      <option value="binaria">Busca binária — O(log n)</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-legenda font-semibold text-tinta-2">
                    Buscar processo (nome ou PID)
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute top-3 left-3 size-4 text-tinta-3"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={hwBusca}
                        onChange={(e) => setHwBusca(e.target.value)}
                        placeholder="Ex.: node, postgres"
                        className="h-11 w-full rounded-raio border border-borda bg-superficie pr-3 pl-9 text-apoio text-tinta placeholder:text-tinta-4"
                      />
                    </div>
                  </label>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-apoio">
                    <thead>
                      <tr className="border-b border-borda text-left text-legenda text-tinta-3">
                        <th scope="col" className="py-2 pr-3">PID</th>
                        <th scope="col" className="py-2 pr-3">Processo</th>
                        <th scope="col" className="py-2 pr-3">Estado</th>
                        <th scope="col" className="py-2 pr-3">Threads</th>
                        <th scope="col" className="py-2">Memória RSS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hardware.processos.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-4 text-tinta-3">
                            Nenhum processo encontrado para o filtro atual.
                          </td>
                        </tr>
                      ) : (
                        hardware.processos.map((proc) => (
                          <tr
                            key={proc.pid}
                            className="border-b border-borda/60 last:border-0"
                          >
                            <td className="py-2 pr-3 tabular-nums text-tinta-2">{proc.pid}</td>
                            <td className="py-2 pr-3 font-semibold text-tinta">{proc.nome}</td>
                            <td className="py-2 pr-3 text-tinta-2">{proc.estado}</td>
                            <td className="py-2 pr-3 tabular-nums">{proc.threads}</td>
                            <td className="py-2 tabular-nums">{formatarKb(proc.rssKb)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* NIVEL 2: CONTAINERS */}
          {aba === "containers" && containers && (
            <div className="flex flex-col gap-6">
              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumo de Containers">
                <CartaoMetrica
                  titulo="Total de containers"
                  valor={String(containers.resumo.total)}
                  detalhe={containers.dockerDisponivel ? "Docker Engine conectado" : "Socket Docker indisponível"}
                  icone={Box}
                />
                <CartaoMetrica
                  titulo="Em execução"
                  valor={String(containers.resumo.emExecucao)}
                  detalhe="Containers ativos no compose"
                  icone={Activity}
                />
                <CartaoMetrica
                  titulo="Reinícios acumulados"
                  valor={String(containers.resumo.reiniciosTotais)}
                  detalhe="Soma de RestartCount dos containers"
                  icone={RefreshCw}
                />
                <CartaoMetrica
                  titulo="OOMKilled"
                  valor={String(containers.resumo.oomKilled)}
                  detalhe={temOom ? "Container morto pelo OOM Killer!" : "Nenhum evento de OOM"}
                  icone={AlertTriangle}
                  destaqueErro={temOom}
                />
              </section>

              <section className="flex flex-col gap-4 rounded-raio border border-borda bg-superficie p-4 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-titulo text-h2 font-bold text-tinta">
                      Containers monitorados
                    </h2>
                    <p className="text-legenda text-tinta-3 tabular-nums">
                      Ordenado por <strong>{containers.aed.algoritmoOrdenacao}</strong> ({containers.aed.comparacoesOrdenacao} comparações, {containers.aed.trocasOrdenacao} trocas)
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Algoritmo de ordenação dos containers"
                      value={cntAlgoritmo}
                      onChange={(e) => setCntAlgoritmo(e.target.value as AlgoritmoOrdenacaoMonitor)}
                      className="h-11 rounded-raio border border-borda bg-superficie px-3 text-apoio text-tinta"
                    >
                      <option value="quick">Quick Sort</option>
                      <option value="merge">Merge Sort</option>
                      <option value="insertion">Insertion Sort</option>
                      <option value="selection">Selection Sort</option>
                    </select>
                    <select
                      aria-label="Campo de ordenação dos containers"
                      value={cntOrdenar}
                      onChange={(e) =>
                        setCntOrdenar(e.target.value as "memoria" | "cpu" | "nome" | "reinicios")
                      }
                      className="h-11 rounded-raio border border-borda bg-superficie px-3 text-apoio text-tinta"
                    >
                      <option value="memoria">Memória</option>
                      <option value="cpu">CPU</option>
                      <option value="reinicios">Reinícios</option>
                      <option value="nome">Nome</option>
                    </select>
                    <input
                      type="search"
                      aria-label="Buscar container"
                      value={cntBusca}
                      onChange={(e) => setCntBusca(e.target.value)}
                      placeholder="Filtrar container..."
                      className="h-11 rounded-raio border border-borda bg-superficie px-3 text-apoio text-tinta placeholder:text-tinta-4"
                    />
                  </div>
                </div>

                {!containers.dockerDisponivel ? (
                  <p className="text-apoio text-tinta-3">
                    O socket Docker (`/var/run/docker.sock`) não está montado no container do coletor.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-apoio">
                      <thead>
                        <tr className="border-b border-borda text-left text-legenda text-tinta-3">
                          <th scope="col" className="py-2 pr-3">Container</th>
                          <th scope="col" className="py-2 pr-3">Status</th>
                          <th scope="col" className="py-2 pr-3">CPU</th>
                          <th scope="col" className="py-2 pr-3">Memória (uso / limite)</th>
                          <th scope="col" className="py-2 pr-3">Reinícios</th>
                          <th scope="col" className="py-2">OOMKilled</th>
                        </tr>
                      </thead>
                      <tbody>
                        {containers.containers.map((c) => {
                          const rodando = c.status === "running";
                          const memAlerta = c.memoriaPercentual >= 80;
                          return (
                            <tr
                              key={c.id}
                              className="border-b border-borda/60 last:border-0"
                            >
                              <td className="py-3 pr-3">
                                <div className="font-semibold text-tinta">{c.nome}</div>
                                <div className="text-legenda text-tinta-3">{c.imagem}</div>
                              </td>
                              <td className="py-3 pr-3">
                                <span
                                  className={`inline-flex rounded-full px-3 py-1 text-legenda font-bold ${
                                    rodando
                                      ? "bg-selo text-superficie"
                                      : "bg-erro text-superficie"
                                  }`}
                                >
                                  {c.status}
                                </span>
                              </td>
                              <td className="py-3 pr-3 tabular-nums">{c.cpuPercentual.toFixed(1)}%</td>
                              <td className="py-3 pr-3">
                                <div className="flex flex-col gap-1">
                                  <span className="tabular-nums text-legenda text-tinta">
                                    {formatarBytes(c.memoriaUsoBytes)} /{" "}
                                    {c.memoriaLimiteBytes > 0
                                      ? formatarBytes(c.memoriaLimiteBytes)
                                      : "Sem limite"}{" "}
                                    ({c.memoriaPercentual.toFixed(1)}%)
                                  </span>
                                  <BarraProgresso
                                    valor={c.memoriaPercentual}
                                    alerta={memAlerta}
                                    critico={c.oomKilled || c.memoriaPercentual >= 95}
                                    rotulo={`Memória de ${c.nome}`}
                                  />
                                </div>
                              </td>
                              <td className="py-3 pr-3 tabular-nums">{c.reinicios}</td>
                              <td className="py-3">
                                {c.oomKilled ? (
                                  <span className="inline-flex rounded-full bg-erro px-3 py-1 text-legenda font-bold text-superficie">
                                    OOMKilled
                                  </span>
                                ) : (
                                  <span className="text-legenda text-selo font-semibold">Não</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* NIVEL 3: SERVICOS E LINHA DO TEMPO DE EVENTOS */}
          {aba === "servicos" && servicos && (
            <div className="flex flex-col gap-6">
              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Saúde dos serviços">
                {servicos.servicos.map((s) => {
                  const ok = s.status === "operacional";
                  const degradado = s.status === "degradado";
                  return (
                    <article
                      key={s.nome}
                      className={`flex flex-col gap-2 rounded-raio border p-4 shadow-card ${
                        ok ? "border-borda bg-superficie" : "border-erro bg-superficie"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-titulo text-h3 font-bold text-tinta">{s.nome}</h2>
                        <span
                          className={`rounded-full px-3 py-1 text-legenda font-bold ${
                            ok
                              ? "bg-selo text-superficie"
                              : degradado
                                ? "bg-aviso text-tinta"
                                : "bg-erro text-superficie"
                          }`}
                        >
                          {ok ? "Operacional" : degradado ? "Degradado" : "Indisponível"}
                        </span>
                      </div>
                      <p className="font-titulo text-h2 font-bold tabular-nums text-tinta">
                        {s.tempoRespostaMs.toFixed(1)} ms
                      </p>
                      <p className="text-legenda text-tinta-3 tabular-nums">
                        Tempo no ar: {formatarUptime(s.tempoNoArSegundos)} · HTTP {s.httpStatus || "—"}
                      </p>
                      <p className="text-legenda text-tinta-3 tabular-nums">
                        Verificações: {s.verificacoes} · Falhas: {s.falhas}
                      </p>
                    </article>
                  );
                })}
              </section>

              <section className="flex flex-col gap-4 rounded-raio border border-borda bg-superficie p-4 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-titulo text-h2 font-bold text-tinta">
                    Linha do tempo de eventos e alertas
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Filtrar eventos por severidade"
                      value={evSeveridade}
                      onChange={(e) =>
                        setEvSeveridade(
                          e.target.value as "TODOS" | "CRITICO" | "ALERTA" | "INFO",
                        )
                      }
                      className="h-11 rounded-raio border border-borda bg-superficie px-3 text-apoio text-tinta"
                    >
                      <option value="TODOS">Todas as severidades</option>
                      <option value="CRITICO">Crítico (OOM / Quedas)</option>
                      <option value="ALERTA">Alerta (Memória / Reinícios)</option>
                      <option value="INFO">Informativo</option>
                    </select>
                    <input
                      type="search"
                      aria-label="Buscar eventos"
                      value={evBusca}
                      onChange={(e) => setEvBusca(e.target.value)}
                      placeholder="Filtrar eventos..."
                      className="h-11 rounded-raio border border-borda bg-superficie px-3 text-apoio text-tinta placeholder:text-tinta-4"
                    />
                  </div>
                </div>

                {!eventos || eventos.eventos.length === 0 ? (
                  <p className="text-apoio text-tinta-3">
                    Nenhum evento registrado para o filtro selecionado.
                  </p>
                ) : (
                  <ol className="flex flex-col gap-3">
                    {eventos.eventos.slice(0, 40).map((ev) => (
                      <li
                        key={ev.id}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-raio border border-borda p-3"
                      >
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-legenda font-bold ${
                                ev.severidade === "CRITICO"
                                  ? "bg-erro text-superficie"
                                  : ev.severidade === "ALERTA"
                                    ? "bg-aviso text-tinta"
                                    : "bg-superficie-2 text-tinta-2"
                              }`}
                            >
                              {ev.severidade}
                            </span>
                            <span className="text-legenda font-semibold text-tinta-2">
                              [{ev.nivel}] {ev.origem}
                            </span>
                          </div>
                          <p className="text-apoio text-tinta">{ev.mensagem}</p>
                        </div>
                        <time className="text-legenda tabular-nums text-tinta-3">
                          {new Date(ev.ocorridoEm).toLocaleString("pt-BR")}
                        </time>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
