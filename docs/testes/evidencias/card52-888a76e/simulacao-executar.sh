#!/usr/bin/env bash
set -euo pipefail

# Uso: em clone da revisão 888a76e, com card52_simulacao NOVO e vazio.
# PGPASSWORD deve ser fornecido pelo ambiente, somente para a instância local.
[[ "${PGHOST:-}" == 127.0.0.1 && "${PGDATABASE:-}" == card52_simulacao ]] || {
  echo "Exige PGHOST=127.0.0.1 e PGDATABASE=card52_simulacao" >&2; exit 1;
}
[[ $# == 1 && "$1" == /tmp/* ]] || { echo "Informe diretório novo de evidências em /tmp" >&2; exit 1; }
ROOT=$(git rev-parse --show-toplevel)
cd "$ROOT"
E=docs/testes/evidencias/card52-888a76e
[[ "$(git hash-object database/sql/08_integracao_persistencia.sql)" == "$(git rev-parse 888a76e:database/sql/08_integracao_persistencia.sql)" ]] || {
  echo "Script 08 difere da revisão verificada" >&2; exit 1;
}
[[ "$(psql -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p','v','m','S','f')")" == 0 ]] || {
  echo "A base precisa estar vazia" >&2; exit 1;
}
mkdir "$1"
OUT=$1
psql -X -v ON_ERROR_STOP=1 -c 'select version();' > "$OUT/ambiente.log"
for f in 01_create_tables.sql 02_integrity_rules.sql 04_create_indexes.sql 07_suporte_exclusao_logica_produto.sql; do
  psql -X -v ON_ERROR_STOP=1 -f "database/sql/$f" >> "$OUT/baseline.log" 2>&1
done
# A coleta não contém os objetos acrescentados após a linha 140 de 08.
head -n 140 database/sql/08_integracao_persistencia.sql | psql -X -v ON_ERROR_STOP=1 >> "$OUT/baseline.log" 2>&1
psql -X -v ON_ERROR_STOP=1 -f "$E/simulacao-fixtures.sql" >> "$OUT/baseline.log" 2>&1
psql -X -v ON_ERROR_STOP=1 -At -F '|' -c "SELECT 'constraint'::text,c.relname::text,conname::text,contype::text,pg_get_constraintdef(k.oid) FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' UNION ALL SELECT 'coluna',table_name::text,column_name::text,is_nullable::text,data_type::text FROM information_schema.columns WHERE table_schema='public' UNION ALL SELECT 'indice',tablename::text,indexname::text,'',indexdef::text FROM pg_indexes WHERE schemaname='public' ORDER BY 1,2,3;" > "$OUT/objetos-card52_legado.txt"
cp "$E/comparar-catalogos.py" "$E/supabase-catalogo.json" "$OUT/"
python3 "$OUT/comparar-catalogos.py" > "$OUT/diff-baseline.txt"
if grep '^## .* ([1-9][0-9]*)$' "$OUT/diff-baseline.txt"; then
  echo "Baseline diverge nos atributos inventariados; upgrade não executado" >&2; exit 1
fi
for rodada in 1 2; do
  psql -X -v ON_ERROR_STOP=1 -f "$E/simulacao-incremento-08.sql" > "$OUT/upgrade-$rodada.log" 2>&1
  for f in 11_regras_integridade_complementares.sql 12_indices_desempenho_consultas.sql 13_fila_eventos_pedido.sql; do
    psql -X -v ON_ERROR_STOP=1 -f "database/sql/$f" >> "$OUT/upgrade-$rodada.log" 2>&1
  done
done
psql -X -v ON_ERROR_STOP=1 -f "$E/simulacao-verificar.sql" > "$OUT/verificar.log" 2>&1
echo "PASS: resultados em $OUT"
