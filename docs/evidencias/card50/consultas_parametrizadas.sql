-- Consultas como o Prisma emite (placeholders + OFFSET), com parâmetros reais.
-- Uso: psql -v ON_ERROR_STOP=1 -f consultas_parametrizadas.sql
-- Rodar antes e depois de aplicar database/sql/12_indices_desempenho_consultas.sql.
\pset pager off
\timing off
ANALYZE avaliacao;
ANALYZE produto;

\echo '=== Q9 moderacao_status (parametrizada) ==='
PREPARE q9 (text, integer) AS
SELECT "public"."avaliacao"."id_avaliacao", "public"."avaliacao"."nota",
       "public"."avaliacao"."comentario", "public"."avaliacao"."data_avaliacao",
       "public"."avaliacao"."status", "public"."avaliacao"."motivo",
       "public"."avaliacao"."sinalizada_em", "public"."avaliacao"."moderada_em",
       "public"."avaliacao"."fk_usuario_id_usuario", "public"."avaliacao"."fk_produto_id_produto"
FROM "public"."avaliacao"
WHERE "public"."avaliacao"."status" = $1
ORDER BY "public"."avaliacao"."data_avaliacao" DESC OFFSET $2;
EXPLAIN (ANALYZE, BUFFERS) EXECUTE q9('EM_MODERACAO', 0);
DEALLOCATE q9;

\echo '=== Q10 moderacao_motivo (parametrizada) ==='
PREPARE q10 (integer) AS
SELECT "public"."avaliacao"."id_avaliacao", "public"."avaliacao"."nota",
       "public"."avaliacao"."comentario", "public"."avaliacao"."data_avaliacao",
       "public"."avaliacao"."status", "public"."avaliacao"."motivo",
       "public"."avaliacao"."sinalizada_em", "public"."avaliacao"."moderada_em",
       "public"."avaliacao"."fk_usuario_id_usuario", "public"."avaliacao"."fk_produto_id_produto"
FROM "public"."avaliacao"
WHERE "public"."avaliacao"."motivo" IS NOT NULL
ORDER BY "public"."avaliacao"."data_avaliacao" DESC OFFSET $1;
EXPLAIN (ANALYZE, BUFFERS) EXECUTE q10(0);
DEALLOCATE q10;

\echo '=== Q11 admin_produtos_pendentes (parametrizada) ==='
PREPARE q11 (boolean, text, integer) AS
SELECT COUNT(*) FROM (
  SELECT "public"."produto"."id_produto" FROM "public"."produto"
  WHERE ("public"."produto"."excluido" = $1 AND "public"."produto"."status_validacao" = $2)
  OFFSET $3
) AS "sub";
EXPLAIN (ANALYZE, BUFFERS) EXECUTE q11(false, 'PENDENTE', 0);
DEALLOCATE q11;

\echo '=== Q18 admin_denuncias (parametrizada) ==='
PREPARE q18 (text, integer) AS
SELECT COUNT(*) FROM (
  SELECT "public"."avaliacao"."id_avaliacao" FROM "public"."avaliacao"
  WHERE "public"."avaliacao"."status" = $1
  OFFSET $2
) AS "sub";
EXPLAIN (ANALYZE, BUFFERS) EXECUTE q18('EM_MODERACAO', 0);
DEALLOCATE q18;

\echo '=== Resultados funcionais ==='
SELECT COUNT(*) AS moderacao FROM avaliacao WHERE status = 'EM_MODERACAO';
SELECT COUNT(*) AS denuncias FROM avaliacao WHERE motivo IS NOT NULL;
SELECT COUNT(*) AS pendentes FROM produto WHERE excluido = false AND status_validacao = 'PENDENTE';
SELECT COUNT(*) AS nao_excluidos FROM produto WHERE excluido = false;
