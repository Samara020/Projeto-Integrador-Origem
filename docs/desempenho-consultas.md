# Índices para consultas do backend (Card #50)

Análise das consultas reais do backend em PostgreSQL, com plano e buffers antes e depois dos índices parciais criados em [`database/sql/12_indices_desempenho_consultas.sql`](../database/sql/12_indices_desempenho_consultas.sql). A paginação da fila de moderação ficou fora desta entrega.

## 1. Ambiente e base

- Base do repositório: `origin/main` em `9092136`.
- PostgreSQL 17 no container `origem-postgres` (porta host `5433`), banco descartável `origem_card50_final`.
- Dados sintéticos de [`massa_representativa.sql`](evidencias/card50/massa_representativa.sql), carregados após `01`, `02`, `04`, `07`, `08`, `11` e `05_seed_dados_reais.sql`; `ANALYZE` ao final.
- Massa: 40.014 produtos, 90.000 pedidos, 180.000 itens de pedido, 140.000 avaliações, 80.006 lojas, 30.008 usuários, 90.000 pagamentos; banco com 141 MB.
- Avaliações: 122.454 `PUBLICADO`, 11.076 `EM_MODERACAO` e 6.470 `REMOVIDO`. Os 11.076 `EM_MODERACAO` são exatamente as mesmas linhas com `motivo` preenchido.

## 2. Consultas medidas

As consultas abaixo são as que o Prisma emite em produção, com placeholders e `OFFSET`. O SQL completo está em [`consultas_parametrizadas.sql`](evidencias/card50/consultas_parametrizadas.sql).

| ID | Origem | Filtro e ordenação | Parâmetros |
|---|---|---|---|
| Q9 | `avaliacao.repository.ts` → `listarParaModeracao({ status })` | `status = $1 ORDER BY data_avaliacao DESC OFFSET $2` | `('EM_MODERACAO', 0)` |
| Q10 | `avaliacao.repository.ts` → `listarParaModeracao({})` | `motivo IS NOT NULL ORDER BY data_avaliacao DESC OFFSET $1` | `(0)` |
| Q11 | `admin.repository.ts` → `listarMetricasAdmin` (validações pendentes) | `COUNT` de `excluido = $1 AND status_validacao = $2 OFFSET $3` | `(false, 'PENDENTE', 0)` |
| Q18 | `admin.repository.ts` → `listarMetricasAdmin` (denúncias) | `COUNT` de `status = $1 OFFSET $2` | `('EM_MODERACAO', 0)` |

## 3. Metodologia

1. Medir com os índices ainda ausentes: 3 execuções de `EXPLAIN (ANALYZE, BUFFERS)` via `PREPARE`/`EXECUTE`, na mesma base e com `ANALYZE` antes de cada rodada.
2. Aplicar `database/sql/12_indices_desempenho_consultas.sql` (idempotente).
3. Repetir as mesmas 3 execuções e comparar plano, buffers e mediana dos tempos.

Os tempos absolutos variam com cache e carga da máquina; por isso a evidência principal é a mudança de plano e a queda de buffers. As 12 amostras estão em [`medicoes.csv`](evidencias/card50/medicoes.csv), e os planos brutos em [`planos_antes.txt`](evidencias/card50/planos_antes.txt) e [`planos_depois.txt`](evidencias/card50/planos_depois.txt).

## 4. Resultado (mediana de 3 execuções)

| Consulta | Antes | Depois | Buffers antes → depois | Plano antes → depois |
|---|---:|---:|---:|---|
| Q9 moderação por status | 28,1 ms | 10,2 ms | 3278 → 183 | `Seq Scan` + `Sort` → `Bitmap Index Scan` + `Bitmap Heap Scan` + `Sort` |
| Q10 moderação por motivo | 22,3 ms | 8,3 ms | 3278 → 183 | `Seq Scan` + `Sort` → `Bitmap Index Scan` + `Bitmap Heap Scan` + `Sort` |
| Q11 produtos pendentes | 9,4 ms | 0,95 ms | 852 → 18 | `Seq Scan` → `Index Only Scan`, `Heap Fetches: 0` |
| Q18 contagem de denúncias | 18,9 ms | 3,8 ms | 3278 → 183 | `Seq Scan` → `Bitmap Index Scan` + `Bitmap Heap Scan` |

Os resultados funcionais não mudaram: 11.076 em moderação, 11.076 com motivo, 5.699 pendentes e 38.099 produtos não excluídos, mantendo a ordem `data_avaliacao DESC`.

## 5. Índices criados e justificativa

```sql
CREATE INDEX IF NOT EXISTS idx_avaliacao_fila_moderacao_data
    ON avaliacao (data_avaliacao DESC)
    WHERE motivo IS NOT NULL OR status = 'EM_MODERACAO';

CREATE INDEX IF NOT EXISTS idx_produto_pendente_validacao
    ON produto (id_produto)
    WHERE status_validacao = 'PENDENTE' AND NOT excluido;
```

- O índice de avaliação cobre Q9, Q10 e Q18. O predicado com `OR` é necessário porque a aplicação lista tanto por `status` quanto por `motivo`; restringir só a `status` deixaria de cobrir avaliações antigas que mantenham `motivo`.
- Um único índice combinado evita manter dois índices sobre o mesmo conjunto de 11.076 linhas.
- O índice de produto usa só a chave para permitir `Index Only Scan` no `COUNT`.
- Custo de escrita: 264 kB e 144 kB no cenário medido. São índices parciais, então crescem apenas com as linhas da fila/pendências, não com a tabela inteira.

## 6. Candidatos descartados

| Candidato | Motivo do descarte |
|---|---|
| `pedido (fk_usuario_id_usuario, data DESC, id_pedidos DESC)` | Planner manteve `idx_pedido_usuario` + sort de 5 linhas; consulta em 0,038 ms, sem ganho. |
| `avaliacao (fk_produto_id_produto, data_avaliacao DESC) WHERE status = 'PUBLICADO'` | Ganho marginal (consulta em 0,041 ms); o índice atual por produto já resolve com poucas linhas. |
| `pagamento (status)` | Planner ignorou o índice e manteve `Seq Scan`; `APROVADO` é ~80% da tabela. |
| Índices para o catálogo padrão/disponível | As consultas retornam ~26 mil de 40 mil produtos; `Seq Scan` em 18–24 ms é a escolha correta. |
| Índice de moderação só por `status` | Cobre Q9/Q18, mas não Q10; o combinado tem o mesmo conjunto de linhas e cobre as três consultas. |

## 7. Limites e riscos

- Q9 e Q10 não têm `LIMIT`: o índice elimina a varredura completa, mas o `Sort` de 11 mil linhas e a serialização com joins continuam. Resolver isso exige paginação, fora do escopo deste card.
- O predicado usa o literal `'EM_MODERACAO'`. Se o valor mudar, o índice deixa de ser usado (sem resultado errado; apenas volta ao plano anterior).
- Prisma não modela índice parcial. A fonte é o SQL, como já ocorre com `idx_produto_recomendacao_ativo`; `prisma migrate`/`db push` não criam estes índices.
- A massa é sintética e não representa a produção; serve para comparar planos na mesma base.

## 8. Instalação

Com `AUTO_SETUP_DB=true` (padrão do Compose), `backend/app/src/lib/setup-db.ts` aplica `07`, `08`, `11` e `12` automaticamente em todo startup. Os testes também aplicam o 12 via `backend/app/tests/setup.ts`.

Com `AUTO_SETUP_DB=false`, ou em uma base já migrada, rode após o `08` (que cria `produto.status_validacao`):

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f database/sql/08_integracao_persistencia.sql \
  -f database/sql/11_regras_integridade_complementares.sql \
  -f database/sql/12_indices_desempenho_consultas.sql
```

O `12` é `IF NOT EXISTS`, então pode ser reaplicado. Para conferir:

```sql
SELECT indexname FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('idx_avaliacao_fila_moderacao_data', 'idx_produto_pendente_validacao');
```

O `initdb` do Compose monta apenas `01`, `02`, `04`, `05` e `07`; o `12` não entra ali porque depende da coluna criada pelo `08`.

## 9. Reprodução

```bash
# 1. Banco descartável
docker exec origem-postgres psql -U origem_user -d origem_db \
  -c "DROP DATABASE IF EXISTS origem_card50_final;" \
  -c "CREATE DATABASE origem_card50_final;"

# 2. Estrutura + seed + massa (ordem usada na medição)
for f in 01_create_tables 02_integrity_rules 04_create_indexes \
         07_suporte_exclusao_logica_produto 08_integracao_persistencia \
         11_regras_integridade_complementares; do
  docker exec -i origem-postgres psql -U origem_user -d origem_card50_final \
    -v ON_ERROR_STOP=1 < "database/sql/$f.sql"
done
docker exec -i origem-postgres psql -U origem_user -d origem_card50_final \
  -v ON_ERROR_STOP=1 < database/sql/05_seed_dados_reais.sql
docker exec -i origem-postgres psql -U origem_user -d origem_card50_final \
  -v ON_ERROR_STOP=1 < docs/evidencias/card50/massa_representativa.sql

# 3. Planos antes
docker exec -i origem-postgres psql -U origem_user -d origem_card50_final \
  -v ON_ERROR_STOP=1 < docs/evidencias/card50/consultas_parametrizadas.sql

# 4. Índices e planos depois
docker exec -i origem-postgres psql -U origem_user -d origem_card50_final \
  -v ON_ERROR_STOP=1 < database/sql/12_indices_desempenho_consultas.sql
docker exec -i origem-postgres psql -U origem_user -d origem_card50_final \
  -v ON_ERROR_STOP=1 < docs/evidencias/card50/consultas_parametrizadas.sql
```
