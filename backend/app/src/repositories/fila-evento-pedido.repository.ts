import prisma from "../lib/prisma";
import { Id, toId } from "../lib/ids";
import { FILA_PEDIDOS_MAX_TENTATIVAS } from "../config";
import { PayloadPedidoCriado } from "../services/eventos-pedido.contract";

export type StatusEventoFila = "PENDENTE" | "PROCESSANDO" | "CONCLUIDO" | "FALHOU";
export type TipoDestinatarioNotificacao = "COMPRADOR" | "ARTESAO";
export type CanalNotificacao = "smtp" | "log";

export interface EventoFilaPedido {
  id: number;
  eventoId: string;
  tipoEvento: string;
  versaoPayload: number;
  pedidoId: number;
  payload: unknown;
  status: StatusEventoFila;
  tentativas: number;
  maxTentativas: number;
  disponivelEm: Date;
  reservadoPor: string | null;
  reservadoEm: Date | null;
  lockExpiraEm: Date | null;
  processadoEm: Date | null;
  falhouEm: Date | null;
  ultimoErro: string | null;
  resultadoResumo: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

export interface NotificacaoPedidoRegistro {
  id: number;
  eventoId: string;
  pedidoId: number;
  destinatarioTipo: TipoDestinatarioNotificacao;
  destinatarioEmail: string;
  canal: CanalNotificacao;
  assunto: string;
  status: string;
  enviadaEm: Date;
}

interface LinhaEventoFilaRaw {
  id_evento: number;
  evento_id: string;
  tipo_evento: string;
  versao_payload: number;
  fk_pedido_id_pedidos: number;
  payload: unknown;
  status: StatusEventoFila;
  tentativas: number;
  max_tentativas: number;
  disponivel_em: Date;
  reservado_por: string | null;
  reservado_em: Date | null;
  lock_expira_em: Date | null;
  processado_em: Date | null;
  falhou_em: Date | null;
  ultimo_erro: string | null;
  resultado_resumo: string | null;
  criado_em: Date;
  atualizado_em: Date;
}

interface LinhaNotificacaoRaw {
  id_notificacao: number;
  evento_id: string;
  fk_pedido_id_pedidos: number;
  destinatario_tipo: TipoDestinatarioNotificacao;
  destinatario_email: string;
  canal: CanalNotificacao;
  assunto: string;
  status: string;
  enviada_em: Date;
}

type ClienteSql = Pick<typeof prisma, "$queryRaw" | "$executeRaw">;

const LIMITE_CARACTERES_ERRO = 1000;

function truncarTexto(texto: string, limite = LIMITE_CARACTERES_ERRO): string {
  const limpo = texto.trim();
  if (limpo.length <= limite) return limpo;
  return `${limpo.slice(0, limite - 3)}...`;
}

function mapearLinhaEvento(linha: LinhaEventoFilaRaw): EventoFilaPedido {
  return {
    id: Number(linha.id_evento),
    eventoId: linha.evento_id,
    tipoEvento: linha.tipo_evento,
    versaoPayload: Number(linha.versao_payload),
    pedidoId: Number(linha.fk_pedido_id_pedidos),
    payload: linha.payload,
    status: linha.status,
    tentativas: Number(linha.tentativas),
    maxTentativas: Number(linha.max_tentativas),
    disponivelEm: new Date(linha.disponivel_em),
    reservadoPor: linha.reservado_por,
    reservadoEm: linha.reservado_em ? new Date(linha.reservado_em) : null,
    lockExpiraEm: linha.lock_expira_em ? new Date(linha.lock_expira_em) : null,
    processadoEm: linha.processado_em ? new Date(linha.processado_em) : null,
    falhouEm: linha.falhou_em ? new Date(linha.falhou_em) : null,
    ultimoErro: linha.ultimo_erro,
    resultadoResumo: linha.resultado_resumo,
    criadoEm: new Date(linha.criado_em),
    atualizadoEm: new Date(linha.atualizado_em),
  };
}

function mapearLinhaNotificacao(linha: LinhaNotificacaoRaw): NotificacaoPedidoRegistro {
  return {
    id: Number(linha.id_notificacao),
    eventoId: linha.evento_id,
    pedidoId: Number(linha.fk_pedido_id_pedidos),
    destinatarioTipo: linha.destinatario_tipo,
    destinatarioEmail: linha.destinatario_email,
    canal: linha.canal,
    assunto: linha.assunto,
    status: linha.status,
    enviadaEm: new Date(linha.enviada_em),
  };
}

export const filaEventoPedidoRepository = {
  async enfileirarEvento(
    dados: {
      eventoId: string;
      tipoEvento: string;
      versaoPayload: number;
      pedidoId: Id;
      payload: PayloadPedidoCriado | Record<string, unknown>;
      maxTentativas?: number;
    },
    client: ClienteSql = prisma
  ): Promise<{ evento: EventoFilaPedido; duplicado: boolean }> {
    const pedidoId = toId(dados.pedidoId);
    const maxTentativas = Math.max(1, Math.floor(dados.maxTentativas ?? FILA_PEDIDOS_MAX_TENTATIVAS));
    const payloadJson = JSON.stringify(dados.payload);

    const inseridos = await client.$queryRaw<LinhaEventoFilaRaw[]>`
      INSERT INTO fila_evento_pedido (
        evento_id,
        tipo_evento,
        versao_payload,
        fk_pedido_id_pedidos,
        payload,
        status,
        tentativas,
        max_tentativas,
        disponivel_em,
        criado_em,
        atualizado_em
      )
      VALUES (
        ${dados.eventoId},
        ${dados.tipoEvento},
        ${dados.versaoPayload},
        ${pedidoId},
        CAST(${payloadJson} AS jsonb),
        'PENDENTE',
        0,
        ${maxTentativas},
        NOW(),
        NOW(),
        NOW()
      )
      ON CONFLICT (evento_id) DO NOTHING
      RETURNING
        id_evento,
        evento_id,
        tipo_evento,
        versao_payload,
        fk_pedido_id_pedidos,
        payload,
        status,
        tentativas,
        max_tentativas,
        disponivel_em,
        reservado_por,
        reservado_em,
        lock_expira_em,
        processado_em,
        falhou_em,
        ultimo_erro,
        resultado_resumo,
        criado_em,
        atualizado_em
    `;

    if (inseridos.length > 0) {
      return { evento: mapearLinhaEvento(inseridos[0]), duplicado: false };
    }

    const existentes = await client.$queryRaw<LinhaEventoFilaRaw[]>`
      SELECT
        id_evento,
        evento_id,
        tipo_evento,
        versao_payload,
        fk_pedido_id_pedidos,
        payload,
        status,
        tentativas,
        max_tentativas,
        disponivel_em,
        reservado_por,
        reservado_em,
        lock_expira_em,
        processado_em,
        falhou_em,
        ultimo_erro,
        resultado_resumo,
        criado_em,
        atualizado_em
      FROM fila_evento_pedido
      WHERE evento_id = ${dados.eventoId}
      LIMIT 1
    `;

    return { evento: mapearLinhaEvento(existentes[0]), duplicado: true };
  },

  async recuperarEventosExpirados(): Promise<{
    recuperadosParaPendente: number;
    marcadosComoFalhou: number;
  }> {
    return prisma.$transaction(async (tx) => {
      const marcadosComoFalhou = await tx.$executeRaw`
        UPDATE fila_evento_pedido
        SET
          status = 'FALHOU',
          falhou_em = NOW(),
          reservado_por = NULL,
          reservado_em = NULL,
          lock_expira_em = NULL,
          ultimo_erro = COALESCE(
            ultimo_erro,
            'Tempo limite de processamento (lease) expirado apos atingir o limite de tentativas.'
          ),
          atualizado_em = NOW()
        WHERE status = 'PROCESSANDO'
          AND lock_expira_em IS NOT NULL
          AND lock_expira_em <= NOW()
          AND tentativas >= max_tentativas
      `;

      const recuperadosParaPendente = await tx.$executeRaw`
        UPDATE fila_evento_pedido
        SET
          status = 'PENDENTE',
          disponivel_em = NOW(),
          reservado_por = NULL,
          reservado_em = NULL,
          lock_expira_em = NULL,
          ultimo_erro = 'Evento recuperado automaticamente apos expiracao do lock do worker anterior.',
          atualizado_em = NOW()
        WHERE status = 'PROCESSANDO'
          AND lock_expira_em IS NOT NULL
          AND lock_expira_em <= NOW()
          AND tentativas < max_tentativas
      `;

      return {
        recuperadosParaPendente: Number(recuperadosParaPendente),
        marcadosComoFalhou: Number(marcadosComoFalhou),
      };
    });
  },

  async reivindicarProximoLote(dados: {
    workerId: string;
    limite: number;
    leaseMs: number;
  }): Promise<EventoFilaPedido[]> {
    const limite = Math.max(1, Math.floor(dados.limite));
    const leaseSegundos = Math.max(0.05, dados.leaseMs / 1000);

    const linhas = await prisma.$queryRaw<LinhaEventoFilaRaw[]>`
      WITH proximo AS (
        SELECT id_evento
        FROM fila_evento_pedido
        WHERE status = 'PENDENTE'
          AND disponivel_em <= NOW()
        ORDER BY disponivel_em ASC, id_evento ASC
        LIMIT ${limite}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE fila_evento_pedido f
      SET
        status = 'PROCESSANDO',
        tentativas = f.tentativas + 1,
        reservado_por = ${dados.workerId},
        reservado_em = NOW(),
        lock_expira_em = NOW() + make_interval(secs => ${leaseSegundos}::double precision),
        atualizado_em = NOW()
      FROM proximo
      WHERE f.id_evento = proximo.id_evento
      RETURNING
        f.id_evento,
        f.evento_id,
        f.tipo_evento,
        f.versao_payload,
        f.fk_pedido_id_pedidos,
        f.payload,
        f.status,
        f.tentativas,
        f.max_tentativas,
        f.disponivel_em,
        f.reservado_por,
        f.reservado_em,
        f.lock_expira_em,
        f.processado_em,
        f.falhou_em,
        f.ultimo_erro,
        f.resultado_resumo,
        f.criado_em,
        f.atualizado_em
    `;

    return linhas.map(mapearLinhaEvento);
  },

  async marcarConcluido(dados: {
    id: number;
    workerId: string;
    resultadoResumo: string;
  }): Promise<boolean> {
    const resumo = truncarTexto(dados.resultadoResumo, 500);
    const atualizados = await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET
        status = 'CONCLUIDO',
        processado_em = NOW(),
        reservado_por = NULL,
        reservado_em = NULL,
        lock_expira_em = NULL,
        ultimo_erro = NULL,
        resultado_resumo = ${resumo},
        atualizado_em = NOW()
      WHERE id_evento = ${dados.id}
        AND status = 'PROCESSANDO'
        AND reservado_por = ${dados.workerId}
    `;

    return Number(atualizados) > 0;
  },

  async registrarFalha(dados: {
    id: number;
    workerId: string;
    erro: string;
    tentativas: number;
    maxTentativas: number;
    backoffMs: number;
  }): Promise<{ statusFinal: "PENDENTE" | "FALHOU"; atualizado: boolean }> {
    const mensagemErro = truncarTexto(dados.erro || "Erro desconhecido ao processar evento.");
    const esgotouTentativas = dados.tentativas >= dados.maxTentativas;

    if (esgotouTentativas) {
      const atualizados = await prisma.$executeRaw`
        UPDATE fila_evento_pedido
        SET
          status = 'FALHOU',
          falhou_em = NOW(),
          reservado_por = NULL,
          reservado_em = NULL,
          lock_expira_em = NULL,
          ultimo_erro = ${mensagemErro},
          atualizado_em = NOW()
        WHERE id_evento = ${dados.id}
          AND status = 'PROCESSANDO'
          AND reservado_por = ${dados.workerId}
      `;
      return { statusFinal: "FALHOU", atualizado: Number(atualizados) > 0 };
    }

    const atrasoSegundos = Math.max(0, dados.backoffMs / 1000);
    const atualizados = await prisma.$executeRaw`
      UPDATE fila_evento_pedido
      SET
        status = 'PENDENTE',
        disponivel_em = NOW() + make_interval(secs => ${atrasoSegundos}::double precision),
        reservado_por = NULL,
        reservado_em = NULL,
        lock_expira_em = NULL,
        ultimo_erro = ${mensagemErro},
        atualizado_em = NOW()
      WHERE id_evento = ${dados.id}
        AND status = 'PROCESSANDO'
        AND reservado_por = ${dados.workerId}
    `;

    return { statusFinal: "PENDENTE", atualizado: Number(atualizados) > 0 };
  },

  async buscarPorEventoId(eventoId: string): Promise<EventoFilaPedido | null> {
    const linhas = await prisma.$queryRaw<LinhaEventoFilaRaw[]>`
      SELECT
        id_evento,
        evento_id,
        tipo_evento,
        versao_payload,
        fk_pedido_id_pedidos,
        payload,
        status,
        tentativas,
        max_tentativas,
        disponivel_em,
        reservado_por,
        reservado_em,
        lock_expira_em,
        processado_em,
        falhou_em,
        ultimo_erro,
        resultado_resumo,
        criado_em,
        atualizado_em
      FROM fila_evento_pedido
      WHERE evento_id = ${eventoId}
      LIMIT 1
    `;
    return linhas.length > 0 ? mapearLinhaEvento(linhas[0]) : null;
  },

  async listarPorPedidoId(pedidoId: Id): Promise<EventoFilaPedido[]> {
    const id = toId(pedidoId);
    const linhas = await prisma.$queryRaw<LinhaEventoFilaRaw[]>`
      SELECT
        id_evento,
        evento_id,
        tipo_evento,
        versao_payload,
        fk_pedido_id_pedidos,
        payload,
        status,
        tentativas,
        max_tentativas,
        disponivel_em,
        reservado_por,
        reservado_em,
        lock_expira_em,
        processado_em,
        falhou_em,
        ultimo_erro,
        resultado_resumo,
        criado_em,
        atualizado_em
      FROM fila_evento_pedido
      WHERE fk_pedido_id_pedidos = ${id}
      ORDER BY id_evento ASC
    `;
    return linhas.map(mapearLinhaEvento);
  },

  async buscarNotificacaoExistente(dados: {
    eventoId: string;
    destinatarioTipo: TipoDestinatarioNotificacao;
    destinatarioEmail: string;
  }): Promise<NotificacaoPedidoRegistro | null> {
    const linhas = await prisma.$queryRaw<LinhaNotificacaoRaw[]>`
      SELECT
        id_notificacao,
        evento_id,
        fk_pedido_id_pedidos,
        destinatario_tipo,
        destinatario_email,
        canal,
        assunto,
        status,
        enviada_em
      FROM notificacao_pedido
      WHERE evento_id = ${dados.eventoId}
        AND destinatario_tipo = ${dados.destinatarioTipo}
        AND destinatario_email = ${dados.destinatarioEmail}
      LIMIT 1
    `;
    return linhas.length > 0 ? mapearLinhaNotificacao(linhas[0]) : null;
  },

  async registrarNotificacao(dados: {
    eventoId: string;
    pedidoId: Id;
    destinatarioTipo: TipoDestinatarioNotificacao;
    destinatarioEmail: string;
    canal: CanalNotificacao;
    assunto: string;
  }): Promise<{ registro: NotificacaoPedidoRegistro; duplicado: boolean }> {
    const pedidoId = toId(dados.pedidoId);
    const inseridos = await prisma.$queryRaw<LinhaNotificacaoRaw[]>`
      INSERT INTO notificacao_pedido (
        evento_id,
        fk_pedido_id_pedidos,
        destinatario_tipo,
        destinatario_email,
        canal,
        assunto,
        status,
        enviada_em
      )
      VALUES (
        ${dados.eventoId},
        ${pedidoId},
        ${dados.destinatarioTipo},
        ${dados.destinatarioEmail},
        ${dados.canal},
        ${dados.assunto},
        'ENVIADA',
        NOW()
      )
      ON CONFLICT (evento_id, destinatario_tipo, destinatario_email) DO NOTHING
      RETURNING
        id_notificacao,
        evento_id,
        fk_pedido_id_pedidos,
        destinatario_tipo,
        destinatario_email,
        canal,
        assunto,
        status,
        enviada_em
    `;

    if (inseridos.length > 0) {
      return { registro: mapearLinhaNotificacao(inseridos[0]), duplicado: false };
    }

    const existente = await this.buscarNotificacaoExistente({
      eventoId: dados.eventoId,
      destinatarioTipo: dados.destinatarioTipo,
      destinatarioEmail: dados.destinatarioEmail,
    });

    return { registro: existente!, duplicado: true };
  },

  async listarNotificacoesPorPedidoId(pedidoId: Id): Promise<NotificacaoPedidoRegistro[]> {
    const id = toId(pedidoId);
    const linhas = await prisma.$queryRaw<LinhaNotificacaoRaw[]>`
      SELECT
        id_notificacao,
        evento_id,
        fk_pedido_id_pedidos,
        destinatario_tipo,
        destinatario_email,
        canal,
        assunto,
        status,
        enviada_em
      FROM notificacao_pedido
      WHERE fk_pedido_id_pedidos = ${id}
      ORDER BY id_notificacao ASC
    `;
    return linhas.map(mapearLinhaNotificacao);
  },

  buscarContextoPedidoParaNotificacao(pedidoId: Id) {
    return prisma.pedido.findUnique({
      where: { id: toId(pedidoId) },
      include: {
        usuario: { select: { id: true, nome: true, email: true } },
        itens: {
          orderBy: { numeroItem: "asc" },
          include: {
            produto: {
              select: {
                id: true,
                nome: true,
                loja: {
                  select: {
                    id: true,
                    nome: true,
                    usuario: { select: { id: true, nome: true, email: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
  },
};
