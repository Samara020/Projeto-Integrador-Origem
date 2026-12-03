"use client";

import {
  Activity,
  AlertTriangle,
  Clock3,
  Gauge,
  RefreshCw,
  Server,
  Wifi,
} from "lucide-react";
import { EstadoErro } from "@/components/ui/EstadoErro";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { useMonitoramentoRede } from "@/hooks/useMonitoramento";
import { formatarInteiro, formatarData } from "@/lib/formato";
import type { ResultadoBenchmarkRede } from "@/types";

function formatarMs(valor: number | null | undefined): string {
  return valor === null || valor === undefined ? "Aguardando leitura" : `${valor.toFixed(2)} ms`;
}

function formatarBytes(bytes: number | undefined): string {
  if (bytes === undefined) return "Sem leitura";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatarPercentual(valor: number | null | undefined): string {
  return valor === null || valor === undefined ? "Aguardando leitura" : `${valor.toFixed(1)}%`;
}

function Cartao({
  titulo,
  valor,
  detalhe,
  icone: Icone,
}: {
  titulo: string;
  valor: string;
  detalhe: string;
  icone: typeof Activity;
}) {
  return (
    <article className="flex min-h-32 flex-col gap-2 rounded-raio border border-borda bg-superficie p-4 shadow-card">
      <h2 className="flex items-center gap-2 text-apoio font-semibold text-tinta-2">
        <Icone className="size-4 text-terracota" aria-hidden="true" />
        {titulo}
      </h2>
      <p className="font-titulo text-h2 font-bold tabular-nums text-tinta">{valor}</p>
      <p className="text-legenda text-tinta-3">{detalhe}</p>
    </article>
  );
}

function IndicadorServico({
  nome,
  status,
  detalhe,
}: {
  nome: string;
  status: string;
  detalhe?: string | null;
}) {
  const operacional = status === "operacional";
  const naoConfigurado = status === "nao_configurado";
  return (
    <li className="flex flex-col gap-1 rounded-raio border border-borda bg-superficie p-3">
      <span className="text-apoio font-semibold text-tinta">{nome}</span>
      <span
        className={`text-apoio font-bold ${operacional ? "text-selo" : naoConfigurado ? "text-aviso" : "text-erro"}`}
      >
        {operacional ? "Operacional" : naoConfigurado ? "Não configurado" : "Indisponível"}
      </span>
      {detalhe && <span className="text-legenda text-tinta-3">{detalhe}</span>}
    </li>
  );
}

function Historico({ itens }: { itens: ResultadoBenchmarkRede[] }) {
  if (itens.length === 0) {
    return (
      <p className="text-apoio text-tinta-3">
        Ainda não há testes publicados. Execute o benchmark de rede para preencher a série histórica.
      </p>
    );
  }

  const recentes = itens.slice(0, 10).reverse();
  const maiorLatencia = Math.max(...recentes.map((item) => item.latenciaMs.media), 1);
  return (
    <div className="flex flex-col gap-4">
      <div
        className="flex h-40 items-end gap-3 border-b border-borda px-2"
        role="img"
        aria-label={`Latência média nos últimos ${recentes.length} benchmarks: ${recentes.map((item) => `${item.cenario} ${item.latenciaMs.media.toFixed(1)} milissegundos`).join(", ")}`}
      >
        {recentes.map((item, indice) => (
          <div
            key={`${item.medidoEm}-${item.cenario}-${indice}`}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
            title={`${item.cenario}: ${formatarMs(item.latenciaMs.media)}`}
          >
            <div
              className="w-full max-w-16 rounded-t-raio bg-terracota"
              style={{ height: `${Math.max(8, (item.latenciaMs.media / maiorLatencia) * 100)}%` }}
            />
            <span className="max-w-full truncate text-legenda text-tinta-3">{item.cenario}</span>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-apoio">
          <caption className="sr-only">Resultados recentes de benchmark de rede</caption>
          <thead>
            <tr className="border-b border-borda text-left text-legenda text-tinta-3">
              <th scope="col" className="py-2 pr-3">Data</th>
              <th scope="col" className="py-2 pr-3">Cenário</th>
              <th scope="col" className="py-2 pr-3">Média / P95 / P99</th>
              <th scope="col" className="py-2 pr-3">Jitter</th>
              <th scope="col" className="py-2">Falhas</th>
            </tr>
          </thead>
          <tbody>
            {itens.slice(0, 10).map((item, indice) => (
              <tr key={`${item.medidoEm}-${item.cenario}-${indice}`} className="border-b border-borda/60 last:border-0">
                <td className="py-2 pr-3 whitespace-nowrap">{new Date(item.medidoEm).toLocaleString("pt-BR")}</td>
                <td className="py-2 pr-3">{item.cenario}</td>
                <td className="py-2 pr-3 tabular-nums">
                  {formatarMs(item.latenciaMs.media)} / {formatarMs(item.latenciaMs.p95)} / {formatarMs(item.latenciaMs.p99)}
                </td>
                <td className="py-2 pr-3 tabular-nums">{formatarMs(item.jitterMs)}</td>
                <td className="py-2 tabular-nums">{item.requisicoesFalhas}/{item.totalRequisicoes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Carregando() {
  return (
    <div className="flex flex-col gap-4" aria-label="Carregando telemetria" aria-busy="true">
      <Esqueleto className="h-8 w-80 max-w-full" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, indice) => <Esqueleto key={indice} className="h-32" />)}
      </div>
      <Esqueleto className="h-56" />
    </div>
  );
}

export default function MonitoramentoRedeAdmin() {
  const consulta = useMonitoramentoRede();
  const dados = consulta.dados;
  const ultimo = dados?.historico[0];
  const alertaLatencia = (ultimo?.latenciaMs.p95 ?? 0) > 500;
  const alertaPerda = (ultimo?.perdaPercentual ?? 0) > 1;
  const alertaJitter = (ultimo?.jitterMs ?? 0) > 100;
  const servicoIndisponivel = dados
    ? Object.values(dados.servicos).some((servico) => servico.status === "indisponivel")
    : false;
  const emDegradacao = alertaLatencia || alertaPerda || alertaJitter || servicoIndisponivel;

  if (consulta.carregando && !dados) return <Carregando />;
  if (consulta.erro && !dados) {
    return <EstadoErro mensagem={consulta.erro.message} aoTentarDeNovo={consulta.recarregar} />;
  }
  if (!dados) return null;

  return (
    <main className="flex flex-col gap-6">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-titulo text-h1 font-bold text-tinta">Monitoramento de rede e sistema</h1>
          <p className="text-apoio text-tinta-2">
            Atualização automática a cada 15 segundos. Última leitura: {new Date(dados.coletadoEm).toLocaleTimeString("pt-BR")}.
          </p>
        </div>
        <button
          type="button"
          onClick={consulta.recarregar}
          className="inline-flex h-11 w-fit items-center gap-2 rounded-raio border border-borda-forte bg-superficie px-4 text-apoio font-bold text-tinta-2 hover:border-tinta-3"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Atualizar agora
        </button>
      </header>

      {consulta.erro && (
        <p role="status" className="rounded-raio border border-aviso bg-areia p-3 text-apoio text-tinta-2">
          A atualização falhou. Exibindo a última leitura válida: {consulta.erro.message}
        </p>
      )}

      {emDegradacao && (
        <div role="alert" className="flex items-start gap-3 rounded-raio border border-erro bg-superficie p-4 text-apoio text-tinta">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-erro" aria-hidden="true" />
          <p>
            Degradação detectada: serviço indisponível ou último benchmark acima dos limiares iniciais
            (P95 acima de 500 ms, falhas acima de 1% ou jitter acima de 100 ms).
          </p>
        </div>
      )}

      <section aria-label="Métricas de rede do último benchmark" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Cartao
          titulo="Latência média"
          valor={formatarMs(ultimo?.latenciaMs.media)}
          detalhe={ultimo ? `Mín. ${formatarMs(ultimo.latenciaMs.minimo)}, máx. ${formatarMs(ultimo.latenciaMs.maximo)} · P95 ${formatarMs(ultimo.latenciaMs.p95)} · P99 ${formatarMs(ultimo.latenciaMs.p99)}` : "Execute um benchmark para obter amostras"}
          icone={Clock3}
        />
        <Cartao
          titulo="Vazão"
          valor={ultimo ? `${ultimo.vazao.requisicoesPorSegundo.toFixed(1)} req/s` : "Aguardando benchmark"}
          detalhe={ultimo ? `${ultimo.vazao.kilobytesPorSegundo.toFixed(1)} KB/s transferidos` : "Taxa baseada em requisições bem-sucedidas"}
          icone={Gauge}
        />
        <Cartao
          titulo="Perda HTTP"
          valor={ultimo ? `${ultimo.perdaPercentual.toFixed(2)}%` : "Aguardando benchmark"}
          detalhe={ultimo ? `${formatarInteiro(ultimo.requisicoesFalhas)} falhas em ${formatarInteiro(ultimo.totalRequisicoes)} chamadas, ${ultimo.timeouts} timeouts` : "Falhas e timeouts de requisições"}
          icone={Wifi}
        />
        <Cartao
          titulo="Jitter médio absoluto"
          valor={ultimo ? formatarMs(ultimo.jitterMs) : "Aguardando benchmark"}
          detalhe={ultimo ? `Variação consecutiva · desvio-padrão ${formatarMs(ultimo.desvioPadraoMs)}` : "Média de |latência seguinte − anterior|"}
          icone={Activity}
        />
      </section>

      <section aria-labelledby="servicos-titulo" className="flex flex-col gap-3 rounded-raio border border-borda bg-superficie p-4 shadow-card">
        <h2 id="servicos-titulo" className="font-titulo text-h3 font-bold">Saúde dos serviços</h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          <IndicadorServico nome="API" status={dados.servicos.api.status} detalhe="Esta resposta confirma que a API está atendendo." />
          <IndicadorServico nome="PostgreSQL e fila" status={dados.servicos.postgres.status} detalhe={dados.servicos.postgres.erro ?? "Consulta real ao banco concluída."} />
          <IndicadorServico nome="Módulo de IA" status={dados.servicos.moduloIa.status} detalhe={dados.servicos.moduloIa.latenciaMs === null ? dados.servicos.moduloIa.status === "nao_configurado" ? "RECOMENDACAO_API_URL não configurada." : "Probe sem resposta." : `Probe /readyz: ${formatarMs(dados.servicos.moduloIa.latenciaMs)} (HTTP ${dados.servicos.moduloIa.httpStatus}).`} />
        </ul>
      </section>

      <section aria-labelledby="sistema-titulo" className="grid gap-4 lg:grid-cols-2">
        <article className="flex flex-col gap-3 rounded-raio border border-borda bg-superficie p-4 shadow-card">
          <h2 id="sistema-titulo" className="flex items-center gap-2 font-titulo text-h3 font-bold">
            <Server className="size-4 text-terracota" aria-hidden="true" />
            Recursos do processo e SO
          </h2>
          <dl className="grid grid-cols-2 gap-3 text-apoio">
            <div><dt className="text-tinta-3">CPU total do SO</dt><dd className="font-bold tabular-nums">{formatarPercentual(dados.sistema.cpuSistemaPercentual)}</dd></div>
            <div><dt className="text-tinta-3">Intervalo da amostra</dt><dd className="font-bold tabular-nums">{dados.sistema.intervaloCpuMs.toFixed(0)} ms</dd></div>
            <div><dt className="text-tinta-3">RSS do backend</dt><dd className="font-bold tabular-nums">{formatarBytes(dados.sistema.memoria.rssBytes)}</dd></div>
            <div><dt className="text-tinta-3">Heap usado / total</dt><dd className="font-bold tabular-nums">{formatarBytes(dados.sistema.memoria.heapUsadoBytes)} / {formatarBytes(dados.sistema.memoria.heapTotalBytes)}</dd></div>
            <div><dt className="text-tinta-3">Memória livre do SO</dt><dd className="font-bold tabular-nums">{formatarBytes(dados.sistema.memoria.memoriaSistemaLivreBytes)}</dd></div>
            <div><dt className="text-tinta-3">Uptime do SO</dt><dd className="font-bold tabular-nums">{(dados.sistema.memoria.uptimeSegundos / 3600).toFixed(1)} h</dd></div>
          </dl>
        </article>

        <article className="flex flex-col gap-3 rounded-raio border border-borda bg-superficie p-4 shadow-card">
          <h2 className="font-titulo text-h3 font-bold">Fila durável de pedidos</h2>
          {dados.filas ? (
            <dl className="grid grid-cols-3 gap-3 text-apoio">
              <div><dt className="text-tinta-3">Pendentes</dt><dd className="font-titulo text-h2 font-bold tabular-nums text-aviso">{formatarInteiro(dados.filas.eventosPedidoPendentes)}</dd></div>
              <div><dt className="text-tinta-3">Processando</dt><dd className="font-titulo text-h2 font-bold tabular-nums text-info">{formatarInteiro(dados.filas.eventosPedidoProcessando)}</dd></div>
              <div><dt className="text-tinta-3">Falhos</dt><dd className="font-titulo text-h2 font-bold tabular-nums text-erro">{formatarInteiro(dados.filas.eventosPedidoFalhos)}</dd></div>
            </dl>
          ) : (
            <p className="text-apoio text-erro">Não foi possível consultar os tamanhos da fila.</p>
          )}
          <p className="text-legenda text-tinta-3">Contagens consultadas diretamente na fila PostgreSQL do backend.</p>
        </article>
      </section>

      <section aria-labelledby="historico-titulo" className="flex flex-col gap-4 rounded-raio border border-borda bg-superficie p-4 shadow-card">
        <div>
          <h2 id="historico-titulo" className="font-titulo text-h3 font-bold">Histórico de benchmarks</h2>
          <p className="text-legenda text-tinta-3">
            Jitter é a média de |Lᵢ − Lᵢ₋₁| entre latências consecutivas; não é desvio-padrão.
            Perda mede requisições HTTP falhas, não captura pacotes IP.
          </p>
        </div>
        <Historico itens={dados.historico} />
      </section>
      <p className="text-legenda text-tinta-3">Histórico recente registrado nesta instância do backend. Atualizado em {formatarData(dados.coletadoEm)}.</p>
    </main>
  );
}
