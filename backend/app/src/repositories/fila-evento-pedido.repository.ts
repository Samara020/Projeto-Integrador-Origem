import prisma from "../lib/prisma";
import { Id, toId } from "../lib/ids";
import { FILA_PEDIDOS_MAX_TENTATIVAS } from "../config";
import {
  PayloadPedidoCriado,
  sanitizarMensagemErro,
} from "../services/eventos-pedido.contract";

export type StatusEventoFila = "PENDENTE" | "PROCESSANDO" | "CONCLUIDO" | "FALHOU";
export type TipoDestinatarioNotificacao = "COMPRADOR" | "ARTESAO";
export type CanalNotificacao = "IN_APP";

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
  usuarioId: number;
  destinatarioTipo: TipoDestinatarioNotificacao;
  destinatarioEmail: string;
  canal: CanalNotificacao;
  assunto: string;
  mensagem: string;
  status: string;
  lida: boolean;
  enviadaEm: Date;
}

export interface NovaNotificacaoPedido {
  usuarioId: number;
  destinatarioTipo: TipoDestinatarioNotificacao;
  destinatarioEmail: string;
  assunto: string;
  mensagem: string;
}

export interface ContextoAntesDeConfirmar {
  eventoId: string;
  pedidoId: number;
  workerId: string;
  inseridas: number;
  reaproveitadas: number;
}

export type GanchoAntesDeConfirmar = (
  contexto: ContextoAntesDeConfirmar
) => Promise<void> | void;

export interface ResultadoEfetivacaoAtomica {
  confirmado: boolean;
  inseridas: number;
  reaproveitadas: number;
  resultadoResumo: string | null;
}

class ErroFencingLease extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroFencingLease";
  }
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
  fk_usuario_id_usuario: number;
  destinatario_tipo: TipoDestinatarioNotificacao;
  destinatario_email: string;
  canal: CanalNotificacao;
  assunto: string;
  mensagem: string;
  status: string;
  lida: boolean;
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
    usuarioId: Number(linha.fk_usuario_id_usuario),
    destinatarioTipo: linha.destinatario_tipo,
    destinatarioEmail: linha.destinatario_email,
    canal: linha.canal,
    assunto: linha.assunto,
    mensagem: linha.mensagem,
    status: linha.status,
    lida: Boolean(linha.lida),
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
          AND lock_expira_em <= clock_timestamp()::timestamp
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
          AND lock_expira_em <= clock_timestamp()::timestamp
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
        reservado_em = clock_timestamp()::timestamp,
        lock_expira_em = clock_timestamp()::timestamp + make_interval(secs => ${leaseSegundos}::double precision),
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

  /**
   * Efetiva as notificações persistidas (efeito de negócio idempotente IN_APP)
   * e marca o evento como CONCLUIDO dentro da mesma transação ACID, condicionada
   * ao fencing token (reservado_por = workerId) e ao lease ainda vigente
   * (lock_expira_em > NOW()). Qualquer queda antes do commit ou expiração de
   * lease desfaz todas as inserções via rollback automático do PostgreSQL.
   */
  async efetivarNotificacoesEConcluirEvento(dados: {
    id: number;
    eventoId: string;
    pedidoId: Id;
    workerId: string;
    notificacoes: NovaNotificacaoPedido[];
    antesDeConfirmar?: GanchoAntesDeConfirmar;
  }): Promise<ResultadoEfetivacaoAtomica> {
    const pedidoId = toId(dados.pedidoId);

    try {
      return await prisma.$transaction(async (tx) => {
        const trava = await tx.$queryRaw<{ id_evento: number }[]>`
          SELECT id_evento
          FROM fila_evento_pedido
          WHERE id_evento = ${dados.id}
            AND status = 'PROCESSANDO'
            AND reservado_por = ${dados.workerId}
            AND lock_expira_em IS NOT NULL
            AND lock_expira_em > clock_timestamp()::timestamp
          FOR UPDATE
        `;

        if (trava.length === 0) {
          return {
            confirmado: false,
            inseridas: 0,
            reaproveitadas: 0,
            resultadoResumo: null,
          };
        }

        let inseridas = 0;
        let reaproveitadas = 0;

        for (const item of dados.notificacoes) {
          const resultadoInsert = await tx.$queryRaw<{ id_notificacao: number }[]>`
            INSERT INTO notificacao_pedido (
              evento_id,
              fk_pedido_id_pedidos,
              fk_usuario_id_usuario,
              destinatario_tipo,
              destinatario_email,
              canal,
              assunto,
              mensagem,
              status,
              lida,
              enviada_em
            )
            VALUES (
              ${dados.eventoId},
              ${pedidoId},
              ${item.usuarioId},
              ${item.destinatarioTipo},
              ${item.destinatarioEmail},
              'IN_APP',
              ${item.assunto},
              ${item.mensagem},
              'DISPONIVEL',
              FALSE,
              NOW()
            )
            ON CONFLICT (evento_id, destinatario_tipo, destinatario_email) DO NOTHING
            RETURNING id_notificacao
          `;

          if (resultadoInsert.length > 0) {
            inseridas += 1;
          } else {
            reaproveitadas += 1;
          }
        }

        if (dados.antesDeConfirmar) {
          await dados.antesDeConfirmar({
            eventoId: dados.eventoId,
            pedidoId,
            workerId: dados.workerId,
            inseridas,
            reaproveitadas,
          });
        }

        const resultadoResumo = truncarTexto(
          `Notificacoes IN_APP do pedido #${pedidoId}: ${inseridas} criada(s), ${reaproveitadas} reaproveitada(s) por idempotencia.`,
          500
        );

        const atualizados = await tx.$executeRaw`
          UPDATE fila_evento_pedido
          SET
            status = 'CONCLUIDO',
            processado_em = NOW(),
            reservado_por = NULL,
            reservado_em = NULL,
            lock_expira_em = NULL,
            ultimo_erro = NULL,
            resultado_resumo = ${resultadoResumo},
            atualizado_em = NOW()
          WHERE id_evento = ${dados.id}
            AND status = 'PROCESSANDO'
            AND reservado_por = ${dados.workerId}
            AND lock_expira_em IS NOT NULL
            AND lock_expira_em > clock_timestamp()::timestamp
        `;

        if (Number(atualizados) === 0) {
          // Forca rollback de qualquer INSERT feito nesta transacao se o lease expirou antes do commit.
          throw new ErroFencingLease("Lease expirado ou lock perdido antes do commit.");
        }

        return {
          confirmado: true,
          inseridas,
          reaproveitadas,
          resultadoResumo,
        };
      });
    } catch (erro) {
      if (erro instanceof ErroFencingLease) {
        return {
          confirmado: false,
          inseridas: 0,
          reaproveitadas: 0,
          resultadoResumo: null,
        };
      }
      throw erro;
    }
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
        AND lock_expira_em IS NOT NULL
        AND lock_expira_em > clock_timestamp()::timestamp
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
    const mensagemErro = sanitizarMensagemErro(
      dados.erro || "Erro desconhecido ao processar evento.",
      LIMITE_CARACTERES_ERRO
    );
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
          AND lock_expira_em IS NOT NULL
          AND lock_expira_em > clock_timestamp()::timestamp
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
        AND lock_expira_em IS NOT NULL
        AND lock_expira_em > clock_timestamp()::timestamp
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

  async listarNotificacoesPorPedidoId(pedidoId: Id): Promise<NotificacaoPedidoRegistro[]> {
    const id = toId(pedidoId);
    const linhas = await prisma.$queryRaw<LinhaNotificacaoRaw[]>`
      SELECT
        id_notificacao,
        evento_id,
        fk_pedido_id_pedidos,
        fk_usuario_id_usuario,
        destinatario_tipo,
        destinatario_email,
        canal,
        assunto,
        mensagem,
        status,
        lida,
        enviada_em
      FROM notificacao_pedido
      WHERE fk_pedido_id_pedidos = ${id}
      ORDER BY id_notificacao ASC
    `;
    return linhas.map(mapearLinhaNotificacao);
  },

  async listarNotificacoesPorUsuario(
    usuarioId: Id,
    pedidoId?: Id
  ): Promise<NotificacaoPedidoRegistro[]> {
    const uid = toId(usuarioId);
    if (pedidoId !== undefined) {
      const pid = toId(pedidoId);
      const linhas = await prisma.$queryRaw<LinhaNotificacaoRaw[]>`
        SELECT
          id_notificacao,
          evento_id,
          fk_pedido_id_pedidos,
          fk_usuario_id_usuario,
          destinatario_tipo,
          destinatario_email,
          canal,
          assunto,
          mensagem,
          status,
          lida,
          enviada_em
        FROM notificacao_pedido
        WHERE fk_usuario_id_usuario = ${uid}
          AND fk_pedido_id_pedidos = ${pid}
        ORDER BY enviada_em DESC, id_notificacao DESC
      `;
      return linhas.map(mapearLinhaNotificacao);
    }

    const linhas = await prisma.$queryRaw<LinhaNotificacaoRaw[]>`
      SELECT
        id_notificacao,
        evento_id,
        fk_pedido_id_pedidos,
        fk_usuario_id_usuario,
        destinatario_tipo,
        destinatario_email,
        canal,
        assunto,
        mensagem,
        status,
        lida,
        enviada_em
      FROM notificacao_pedido
      WHERE fk_usuario_id_usuario = ${uid}
      ORDER BY enviada_em DESC, id_notificacao DESC
    `;
    return linhas.map(mapearLinhaNotificacao);
  },

  async buscarParticipantesDoPedido(pedidoId: Id): Promise<{
    pedidoId: number;
    compradorId: number;
    artesaosIds: number[];
  } | null> {
    const pedido = await prisma.pedido.findUnique({
      where: { id: toId(pedidoId) },
      select: {
        id: true,
        usuarioId: true,
        itens: {
          select: {
            produto: {
              select: {
                loja: {
                  select: { usuarioId: true },
                },
              },
            },
          },
        },
      },
    });

    if (!pedido) return null;

    const artesaosIds = Array.from(
      new Set(
        pedido.itens
          .map((item) => item.produto.loja?.usuarioId)
          .filter((id): id is number => typeof id === "number")
      )
    );

    return {
      pedidoId: Number(pedido.id),
      compradorId: Number(pedido.usuarioId),
      artesaosIds,
    };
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
