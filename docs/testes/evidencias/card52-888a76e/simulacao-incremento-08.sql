-- Somente simulação local baseada no inventário limitado; não aplicar em produção.
\set ON_ERROR_STOP on
BEGIN;
ALTER TABLE pagamento ADD COLUMN IF NOT EXISTS chave_idempotencia VARCHAR(120),
                      ADD COLUMN IF NOT EXISTS motivo TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pagamento_chave_idempotencia
    ON public.pagamento (chave_idempotencia);
CREATE TABLE IF NOT EXISTS tentativa_login (
    email VARCHAR(254) PRIMARY KEY,
    tentativas INTEGER NOT NULL DEFAULT 0,
    bloqueado_ate TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT NOW()
);
COMMIT;
