import { randomUUID } from "crypto";
import {
  FILA_PEDIDOS_BACKOFF_BASE_MS,
  FILA_PEDIDOS_BACKOFF_TETO_MS,
  FILA_PEDIDOS_INTERVALO_MS,
  FILA_PEDIDOS_LEASE_MS,
  FILA_PEDIDOS_LOTE,
} from "../config";
import { enviarEmail, MensagemEmail } from "../lib/email";
import {
  EventoFilaPedido,
  filaEventoPedidoRepository,
  TipoDestinatarioNotificacao,
} from "../repositories/fila-evento-pedido.repository";
import {
  calcularBackoffMs,
  TIPO_EVENTO_PEDIDO_CRIADO,
  validarPayloadPedidoCriado,
} from "./eventos-pedido.contract";

export type EnviadorEmailFn = (
  mensagem: MensagemEmail
) => Promise<{ enviado: boolean; canal: "smtp" | "log" }>;

export interface LoggerWorker {
  info: (mensagem: string) => void;
  warn: (mensagem: string) => void;
  error: (mensagem: string, erro?: unknown) => void;
}

export interface OpcoesCicloProcessamento {
  workerId?: string;
  limiteLote?: number;
  leaseMs?: number;
  backoffBaseMs?: number;
  backoffTetoMs?: number;
  enviarEmailFn?: EnviadorEmailFn;
  logger?: LoggerWorker;
}

export interface ResumoCicloProcessamento {
  workerId: string;
  recuperadosParaPendente: number;
  marcadosComoFalhouPorLease: number;
  reivindicados: number;
  concluidos: number;
  reagendados: number;
  falharamDefinitivamente: number;
  fencingPerdido: number;
}

const loggerPadrao: LoggerWorker = {
  info: (mensagem) => {
    if (process.env.NODE_ENV !== "test") console.info(`[worker-pedidos] ${mensagem}`);
  },
  warn: (mensagem) => {
    if (process.env.NODE_ENV !== "test") console.warn(`[worker-pedidos] ${mensagem}`);
  },
  error: (mensagem, erro) => {
    if (process.env.NODE_ENV !== "test") console.error(`[worker-pedidos] ${mensagem}`, erro ?? "");
  },
};

function formatarMoeda(valor: number): string {
  return `R$ ${valor.toFixed(2).replace(".", ",")}`;
}

function extrairMensagemErro(erro: unknown): string {
  if (erro instanceof Error && erro.message.trim()) {
    return erro.message;
  }
  return String(erro || "Erro desconhecido no processamento do evento.");
}

interface DestinatarioNotificacao {
  tipo: TipoDestinatarioNotificacao;
  email: string;
  assunto: string;
  texto: string;
}

function montarDestinatariosPedidoCriado(
  pedido: NonNullable<
    Awaited<ReturnType<typeof filaEventoPedidoRepository.buscarContextoPedidoParaNotificacao>>
  >,
  valorFrete: number,
  valorTotal: number,
  quantidadeItens: number
): DestinatarioNotificacao[] {
  const destinatarios: DestinatarioNotificacao[] = [];
  const resumoItens = pedido.itens
    .map(
      (item) =>
        `- ${item.produto.nome} x${item.quantidade} (${formatarMoeda(Number(item.subtotal))})`
    )
    .join("\n");

  if (pedido.usuario?.email) {
    destinatarios.push({
      tipo: "COMPRADOR",
      email: pedido.usuario.email,
      assunto: `Origem · Pedido #${pedido.id} recebido`,
      texto: [
        `Ola, ${pedido.usuario.nome}!`,
        "",
        `Recebemos seu pedido #${pedido.id} (${quantidadeItens} item(ns)).`,
        `Status atual: ${pedido.status}.`,
        `Frete: ${formatarMoeda(valorFrete)} | Total: ${formatarMoeda(valorTotal)}.`,
        "",
        "Itens do pedido:",
        resumoItens,
      ].join("\n"),
    });
  }

  const artesaosPorEmail = new Map<
    string,
    { nomeArtesao: string; nomeLoja: string; itens: string[] }
  >();

  for (const item of pedido.itens) {
    const loja = item.produto.loja;
    const artesao = loja?.usuario;
    if (!artesao?.email) continue;

    const chave = artesao.email.trim().toLowerCase();
    const existente = artesaosPorEmail.get(chave);
    const linhaItem = `- ${item.produto.nome} x${item.quantidade} (${formatarMoeda(Number(item.subtotal))})`;
    if (existente) {
      existente.itens.push(linhaItem);
    } else {
      artesaosPorEmail.set(chave, {
        nomeArtesao: artesao.nome,
        nomeLoja: loja.nome,
        itens: [linhaItem],
      });
    }
  }

  for (const [email, dados] of artesaosPorEmail.entries()) {
    destinatarios.push({
      tipo: "ARTESAO",
      email,
      assunto: `Origem · Novo pedido #${pedido.id} para ${dados.nomeLoja}`,
      texto: [
        `Ola, ${dados.nomeArtesao}!`,
        "",
        `Um novo pedido (#${pedido.id}) com pecas da loja ${dados.nomeLoja} foi registrado.`,
        `Status atual: ${pedido.status}.`,
        "",
        "Itens da sua loja:",
        dados.itens.join("\n"),
      ].join("\n"),
    });
  }

  return destinatarios;
}

export async function processarEventoPedido(
  evento: EventoFilaPedido,
  opcoes: Pick<OpcoesCicloProcessamento, "enviarEmailFn"> = {}
): Promise<string> {
  if (evento.tipoEvento !== TIPO_EVENTO_PEDIDO_CRIADO) {
    throw new Error(`Tipo de evento nao suportado: ${evento.tipoEvento}`);
  }

  const payload = validarPayloadPedidoCriado(evento.payload);
  const pedido = await filaEventoPedidoRepository.buscarContextoPedidoParaNotificacao(
    payload.pedidoId
  );

  if (!pedido) {
    throw new Error(
      `Pedido #${payload.pedidoId} nao encontrado para processamento do evento ${evento.eventoId}.`
    );
  }

  const enviador = opcoes.enviarEmailFn ?? enviarEmail;
  const destinatarios = montarDestinatariosPedidoCriado(
    pedido,
    payload.valorFrete,
    payload.valorTotal,
    payload.quantidadeItens
  );

  let enviadas = 0;
  let reaproveitadas = 0;

  for (const destinatario of destinatarios) {
    const existente = await filaEventoPedidoRepository.buscarNotificacaoExistente({
      eventoId: evento.eventoId,
      destinatarioTipo: destinatario.tipo,
      destinatarioEmail: destinatario.email,
    });

    if (existente) {
      reaproveitadas += 1;
      continue;
    }

    const envio = await enviador({
      para: destinatario.email,
      assunto: destinatario.assunto,
      texto: destinatario.texto,
    });

    const registro = await filaEventoPedidoRepository.registrarNotificacao({
      eventoId: evento.eventoId,
      pedidoId: payload.pedidoId,
      destinatarioTipo: destinatario.tipo,
      destinatarioEmail: destinatario.email,
      canal: envio.canal,
      assunto: destinatario.assunto,
    });

    if (registro.duplicado) {
      reaproveitadas += 1;
    } else {
      enviadas += 1;
    }
  }

  return `Notificacoes do pedido #${payload.pedidoId}: ${enviadas} enviada(s), ${reaproveitadas} reaproveitada(s) por idempotencia.`;
}

export async function executarCicloProcessamento(
  opcoes: OpcoesCicloProcessamento = {}
): Promise<ResumoCicloProcessamento> {
  const workerId = opcoes.workerId ?? `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
  const limite = opcoes.limiteLote ?? FILA_PEDIDOS_LOTE;
  const leaseMs = opcoes.leaseMs ?? FILA_PEDIDOS_LEASE_MS;
  const backoffBaseMs = opcoes.backoffBaseMs ?? FILA_PEDIDOS_BACKOFF_BASE_MS;
  const backoffTetoMs = opcoes.backoffTetoMs ?? FILA_PEDIDOS_BACKOFF_TETO_MS;
  const logger = opcoes.logger ?? loggerPadrao;

  const recuperacao = await filaEventoPedidoRepository.recuperarEventosExpirados();
  if (recuperacao.recuperadosParaPendente > 0 || recuperacao.marcadosComoFalhou > 0) {
    logger.warn(
      `Recuperacao de locks expirados: ${recuperacao.recuperadosParaPendente} reenviado(s) para PENDENTE, ${recuperacao.marcadosComoFalhou} marcado(s) como FALHOU.`
    );
  }

  const eventos = await filaEventoPedidoRepository.reivindicarProximoLote({
    workerId,
    limite,
    leaseMs,
  });

  const resumo: ResumoCicloProcessamento = {
    workerId,
    recuperadosParaPendente: recuperacao.recuperadosParaPendente,
    marcadosComoFalhouPorLease: recuperacao.marcadosComoFalhou,
    reivindicados: eventos.length,
    concluidos: 0,
    reagendados: 0,
    falharamDefinitivamente: 0,
    fencingPerdido: 0,
  };

  for (const evento of eventos) {
    try {
      const resultadoResumo = await processarEventoPedido(evento, {
        enviarEmailFn: opcoes.enviarEmailFn,
      });

      const concluiu = await filaEventoPedidoRepository.marcarConcluido({
        id: evento.id,
        workerId,
        resultadoResumo,
      });

      if (concluiu) {
        resumo.concluidos += 1;
        logger.info(`Evento ${evento.eventoId} concluido (tentativa ${evento.tentativas}/${evento.maxTentativas}).`);
      } else {
        resumo.fencingPerdido += 1;
        logger.warn(
          `Lock perdido antes de concluir evento ${evento.eventoId} (worker=${workerId}).`
        );
      }
    } catch (erro) {
      const mensagemErro = extrairMensagemErro(erro);
      const backoffMs = calcularBackoffMs(evento.tentativas, backoffBaseMs, backoffTetoMs);
      const falha = await filaEventoPedidoRepository.registrarFalha({
        id: evento.id,
        workerId,
        erro: mensagemErro,
        tentativas: evento.tentativas,
        maxTentativas: evento.maxTentativas,
        backoffMs,
      });

      if (!falha.atualizado) {
        resumo.fencingPerdido += 1;
        logger.warn(
          `Lock perdido ao registrar falha do evento ${evento.eventoId} (worker=${workerId}).`
        );
      } else if (falha.statusFinal === "FALHOU") {
        resumo.falharamDefinitivamente += 1;
        logger.error(
          `Evento ${evento.eventoId} falhou definitivamente apos ${evento.tentativas}/${evento.maxTentativas} tentativa(s): ${mensagemErro}`
        );
      } else {
        resumo.reagendados += 1;
        logger.warn(
          `Evento ${evento.eventoId} falhou (tentativa ${evento.tentativas}/${evento.maxTentativas}); reagendado em ${backoffMs}ms: ${mensagemErro}`
        );
      }
    }
  }

  return resumo;
}

export interface OpcoesWorkerFila extends OpcoesCicloProcessamento {
  intervaloMs?: number;
}

export class WorkerFilaPedidos {
  private readonly workerId: string;
  private readonly intervaloMs: number;
  private readonly opcoes: OpcoesCicloProcessamento;
  private readonly logger: LoggerWorker;
  private ativo = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private cicloAtual: Promise<ResumoCicloProcessamento | null> | null = null;

  constructor(opcoes: OpcoesWorkerFila = {}) {
    this.workerId = opcoes.workerId ?? `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
    this.intervaloMs = opcoes.intervaloMs ?? FILA_PEDIDOS_INTERVALO_MS;
    this.logger = opcoes.logger ?? loggerPadrao;
    this.opcoes = {
      ...opcoes,
      workerId: this.workerId,
      logger: this.logger,
    };
  }

  obterWorkerId(): string {
    return this.workerId;
  }

  estaAtivo(): boolean {
    return this.ativo;
  }

  iniciar(): void {
    if (this.ativo) return;
    this.ativo = true;
    this.logger.info(
      `Worker iniciado (id=${this.workerId}, intervalo=${this.intervaloMs}ms).`
    );
    this.agendarProximoCiclo(0);
  }

  async executarAgora(): Promise<ResumoCicloProcessamento | null> {
    if (this.cicloAtual) {
      return this.cicloAtual;
    }

    this.cicloAtual = executarCicloProcessamento(this.opcoes)
      .catch((erro) => {
        this.logger.error("Erro inesperado no ciclo do worker de pedidos:", erro);
        return null;
      })
      .finally(() => {
        this.cicloAtual = null;
      });

    return this.cicloAtual;
  }

  async parar(): Promise<void> {
    this.ativo = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.cicloAtual) {
      await this.cicloAtual;
    }
    this.logger.info(`Worker encerrado (id=${this.workerId}).`);
  }

  private agendarProximoCiclo(atrasoMs: number): void {
    if (!this.ativo) return;
    this.timer = setTimeout(async () => {
      this.timer = null;
      if (!this.ativo) return;
      const resumo = await this.executarAgora();
      if (!this.ativo) return;
      // Se processou um lote cheio, agenda rapidamente para drenar a fila sem atraso ocioso.
      const limiteLote = this.opcoes.limiteLote ?? FILA_PEDIDOS_LOTE;
      const proximoAtraso =
        resumo && resumo.reivindicados >= limiteLote ? 50 : this.intervaloMs;
      this.agendarProximoCiclo(proximoAtraso);
    }, atrasoMs);
  }
}
