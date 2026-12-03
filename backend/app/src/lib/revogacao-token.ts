import { createHash } from "crypto";
import prisma from "./prisma";

export interface ClienteSql {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
}

let tabelasInicializadas = false;
let inicializacaoTabelas: Promise<void> | null = null;

export function resetarCacheTabelasRevogacao(): void {
  tabelasInicializadas = false;
  inicializacaoTabelas = null;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function garantirTabelas(): Promise<void> {
  if (tabelasInicializadas) return;
  if (!inicializacaoTabelas) {
    inicializacaoTabelas = inicializarTabelas().finally(() => {
      inicializacaoTabelas = null;
    });
  }
  await inicializacaoTabelas;
}

async function inicializarTabelas(): Promise<void> {
  // Verifica primeiro no catálogo de leitura para evitar DDL em runtime quando
  // as tabelas já foram criadas por migração (ex.: papel sem CREATE no schema public).
  const estado = await prisma.$queryRawUnsafe<
    {
      tokens_existe: boolean;
      sessoes_existe: boolean;
      coluna_versao_existe: boolean;
    }[]
  >(`
    SELECT
      to_regclass('tokens_revogados') IS NOT NULL AS tokens_existe,
      to_regclass('sessoes_invalidadas_usuario') IS NOT NULL AS sessoes_existe,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'sessoes_invalidadas_usuario'
          AND column_name = 'versao_sessao'
      ) AS coluna_versao_existe
  `);

  const { tokens_existe, sessoes_existe, coluna_versao_existe } = estado[0] ?? {
    tokens_existe: false,
    sessoes_existe: false,
    coluna_versao_existe: false,
  };

  if (!tokens_existe) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS tokens_revogados (
        token_hash VARCHAR(64) PRIMARY KEY,
        expira_em BIGINT NOT NULL
      )
    `);
  }

  if (!sessoes_existe) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS sessoes_invalidadas_usuario (
        usuario_id VARCHAR(64) PRIMARY KEY,
        invalidado_ate BIGINT NOT NULL,
        versao_sessao INTEGER NOT NULL DEFAULT 1
      )
    `);
  } else if (!coluna_versao_existe) {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE sessoes_invalidadas_usuario
      ADD COLUMN IF NOT EXISTS versao_sessao INTEGER NOT NULL DEFAULT 1
    `);
  }

  tabelasInicializadas = true;
}

export async function revogarToken(token: string, expiraEmSegundos?: number): Promise<void> {
  await garantirTabelas();
  const agora = Math.floor(Date.now() / 1000);
  const exp = expiraEmSegundos ?? agora + 7 * 24 * 60 * 60;
  if (exp <= agora) return;

  const hash = hashToken(token);
  await prisma.$executeRawUnsafe(
    `DELETE FROM tokens_revogados WHERE expira_em <= $1`,
    agora
  );
  await prisma.$executeRawUnsafe(
    `INSERT INTO tokens_revogados (token_hash, expira_em)
     VALUES ($1, $2)
     ON CONFLICT (token_hash) DO UPDATE SET expira_em = EXCLUDED.expira_em`,
    hash,
    exp
  );
}

export async function tokenFoiRevogado(token: string): Promise<boolean> {
  await garantirTabelas();
  const agora = Math.floor(Date.now() / 1000);
  const hash = hashToken(token);

  const registros = await prisma.$queryRawUnsafe<{ expira_em: bigint | number }[]>(
    `SELECT expira_em FROM tokens_revogados WHERE token_hash = $1 LIMIT 1`,
    hash
  );

  if (!registros || registros.length === 0) return false;
  const exp = Number(registros[0].expira_em);
  if (exp <= agora) {
    await prisma.$executeRawUnsafe(
      `DELETE FROM tokens_revogados WHERE token_hash = $1`,
      hash
    );
    return false;
  }
  return true;
}

export async function obterVersaoSessaoUsuario(
  usuarioId: string,
  cliente: ClienteSql = prisma
): Promise<number> {
  await garantirTabelas();
  const registros = await cliente.$queryRawUnsafe<{ versao_sessao?: number | bigint }[]>(
    `SELECT versao_sessao FROM sessoes_invalidadas_usuario WHERE usuario_id = $1 LIMIT 1`,
    String(usuarioId)
  );
  if (!registros || registros.length === 0) return 1;
  return Number(registros[0].versao_sessao) || 1;
}

export async function invalidarSessoesUsuario(usuarioId: string): Promise<void> {
  await garantirTabelas();
  const agora = Math.floor(Date.now() / 1000);
  await prisma.$executeRawUnsafe(
    `INSERT INTO sessoes_invalidadas_usuario (usuario_id, invalidado_ate, versao_sessao)
     VALUES ($1, $2, 2)
     ON CONFLICT (usuario_id) DO UPDATE SET
       invalidado_ate = EXCLUDED.invalidado_ate,
       versao_sessao = COALESCE(sessoes_invalidadas_usuario.versao_sessao, 1) + 1`,
    String(usuarioId),
    agora
  );
}

export async function sessaoUsuarioInvalidada(
  usuarioId: string,
  _emitidoEm?: number,
  sv?: number
): Promise<boolean> {
  // Tokens sem claim de versão monotônica (sv inteiro >= 1) são sempre rejeitados;
  // nenhuma exceção para tokens legados sem sv é permitida.
  if (typeof sv !== "number" || !Number.isInteger(sv) || sv < 1) {
    return true;
  }

  await garantirTabelas();
  const registros = await prisma.$queryRawUnsafe<{ invalidado_ate: bigint | number; versao_sessao?: number | bigint }[]>(
    `SELECT invalidado_ate, versao_sessao FROM sessoes_invalidadas_usuario WHERE usuario_id = $1 LIMIT 1`,
    String(usuarioId)
  );
  const versaoAtual =
    !registros || registros.length === 0 ? 1 : Number(registros[0].versao_sessao) || 1;

  // Exige correspondência estrita (sv === versaoAtual), independentemente do segundo (iat).
  // Rejeita sessões anteriores (sv < versaoAtual) e versões divergentes/forjadas (sv > versaoAtual).
  return sv !== versaoAtual;
}
