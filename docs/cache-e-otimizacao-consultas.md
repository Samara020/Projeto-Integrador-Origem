# Cache e Otimização de Consultas — Marketplace Origem

Documentação técnica da estratégia de cache em memória, otimizações de consultas SQL/Prisma, avaliação de índices no PostgreSQL 17, proteção de fluxos críticos de compra/estoque e medições empíricas com e sem cache.

---

## 1. Consultas Frequentes e Custosas Identificadas

| Origem | Endpoint / Método | Característica | Decisão |
|---|---|---|---|
| Listagem do catálogo público | `GET /produtos` (`produtoService.listarComCache`) | Alta frequência de leitura na vitrine e filtros; carregava todo o catálogo + avaliações em memória | **Cache com TTL (`60 s`) + paginação/ordenação em SQL + remoção de JOIN desnecessário** |
| Detalhe público de peça | `GET /produtos/:id` (`produtoService.buscarPublicoComCache`) | Leitura recorrente em páginas de produto | **Cache com TTL (`60 s`) + invalidação por ID e por evento** |
| Catálogo para recomendações | `GET /produtos/recomendacoes` (`recomendacaoService.recomendar`) | Carregava todos os produtos ativos com `avaliacoes` e filtrava `statusValidacao` em memória | **Otimização SQL direta (sem cache em memória) para refletir em tempo real alterações de elegibilidade/estoque (TP09), com filtro `statusValidacao = 'APROVADA'` no SQL e remoção do JOIN em `avaliacoes`** |
| Metadados do catálogo | `GET /categorias`, `GET /tecnicas`, `GET /regioes` (`catalogoService`) | Leituras quase estáticas executadas em toda abertura de vitrine/filtros | **Cache com TTL (`300 s` / 5 min) + índice parcial em `tecnica`** |
| Indicadores públicos | `GET /indicadores` (`catalogoService.indicadoresComCache`) | 3 agregações/contagens em toda chamada (antes acopladas na rota) | **Extraído para `catalogoService` + cache com TTL (`60 s`)** |
| Verificação de compra em avaliações | `avaliacaoService.listarPorProduto` e `listarPorComprador` | **Padrão N+1** (1 consulta de `pedido` por avaliação em loop/`Promise.all`) | **Consulta única em lote (`IN`) no PostgreSQL** |
| Fila de validação admin | `produtoService.listarPendentes({ status })` | Carregava todos os produtos e filtrava `statusValidacao` em memória | **Filtro empurrado ao SQL (`produtoRepository.listarTodos(status)`), aproveitando `idx_produto_pendente_validacao`** |

---

## 2. Estratégia e Tecnologia de Cache

- **Implementação:** [`backend/app/src/lib/cache.ts`](../backend/app/src/lib/cache.ts) (`CacheMemoria` + instância `cacheCatalogo`).
- **Tecnologia compatível com a arquitetura:** cache **in-process em memória no Node.js** (zero dependências externas), compatível tanto com Docker Compose quanto com deploy serverless/container sem exigir infraestrutura adicional de Redis nesta etapa, mantendo interface isolada para eventual substituição por cache distribuído em cenários multi-réplica.
- **Políticas adotadas:**
  - **TTL explícito por classe de dado** (configurável em [`backend/app/src/config.ts`](../backend/app/src/config.ts)):
    - `CACHE_TTL_PRODUTOS_MS` = `60.000 ms` (60 s) para listagens, detalhes públicos, recomendações e indicadores.
    - `CACHE_TTL_META_MS` = `300.000 ms` (5 min) para categorias, técnicas e regiões.
    - `CACHE_MAX_ENTRADAS` = `500` com **despejo LRU** (remove chaves vencidas primeiro e, se necessário, a menos recentemente usada).
    - `CACHE_HABILITADO` (`true` por padrão; `false` ativa `BYPASS` para diagnóstico/benchmark).
  - **Clonagem defensiva (`structuredClone`)** na leitura e escrita para evitar corrupção por mutação em memória.
  - **Observabilidade HTTP:** cabeçalho `X-Cache: HIT | MISS | BYPASS` exposto nas rotas cacheadas e incluído em `CORS exposedHeaders` ([`backend/app/src/index.ts`](../backend/app/src/index.ts)).

---

## 3. Invalidação e Proteção de Dados Críticos

### 3.1. Matriz de invalidação (garantia contra interface desatualizada)

| Evento de escrita | Arquivo | Ação no cache |
|---|---|---|
| Cadastrar produto | `produto.service.ts` → `criar` | `invalidarCacheCatalogoCompleto()` (inclui `categorias`, `tecnicas`, `regioes`, `indicadores`, listagens, detalhes e recomendações) |
| Atualizar produto | `produto.service.ts` → `atualizar` | `invalidarCacheProdutos(id)` |
| Atualizar estoque ou pausa | `produto.service.ts` → `atualizarEstoque` | `invalidarCacheProdutos(id)` |
| Inativar / excluir produto | `produto.service.ts` → `inativar` | `invalidarCacheProdutos(id)` |
| Aprovar / reprovar curadoria | `produto.service.ts` → `validar` | `invalidarCacheProdutos(id)` |
| Finalizar checkout (baixa de estoque) | `pedido.service.ts` → `checkout` | `invalidarCacheProdutos()` |
| Cancelar pedido (reposição de estoque) | `pedido.service.ts` → `atualizarStatus` | `invalidarCacheProdutos()` |
| Pagamento recusado/expirado (libera reserva) | `pagamento.service.ts` → `processar` | `invalidarCacheProdutos()` |
| Criar ou moderar avaliação | `avaliacao.service.ts` → `criar`, `moderar` | `invalidarCacheProdutos(produtoId)` |
| Atualizar perfil/loja do artesão | `artesao.service.ts` → `salvarMeuPerfil` | `invalidarCacheProdutos()` |

### 3.2. Dados críticos que NUNCA dependem do cache
Todos os fluxos sensíveis continuam lendo e gravando diretamente no PostgreSQL com travas transacionais:
- **Carrinho (`carrinho.service.ts` / `carrinho.repository.ts`):** `adicionarItemComTrava`, `removerItemComTrava`, `atualizarQuantidadeComTrava` (`SELECT ... FOR UPDATE`).
- **Checkout (`pedido.service.ts` / `pedido.repository.ts`):** `criarCheckout` trava o carrinho com `FOR UPDATE`, relê o preço real do banco e decrementa estoque condicionalmente (`quantidadeDisponivel >= item.quantidade`).
- **Pagamento (`pagamento.service.ts` / `pagamento.repository.ts`):** validação de status, chave de idempotência (`uq_pagamento_chave_idempotencia`) e liberação atômica de estoque.
- **Edição interna do artesão / admin:** `produtoService.buscarPorId`, `listarPeloArtesao` e `listarPendentes` consultam sempre o PostgreSQL.

---

## 4. Otimizações de Consultas SQL/Prisma

1. **Paginação e ordenação SQL em `produtoRepository.listar` (`backend/app/src/repositories/produto.repository.ts`):**
   - No fluxo padrão da vitrine (sem busca textual `termo` e sem filtro/ordenação por `avaliacao`), `orderBy`, `skip`, `take` e `count` passaram a executar diretamente no PostgreSQL via `Promise.all`, removendo a carga integral do catálogo em memória e eliminando o `JOIN` desnecessário na tabela `avaliacao`.
2. **Eliminação do padrão N+1 em `avaliacaoService` (`backend/app/src/services/avaliacao.service.ts` e `avaliacao.repository.ts`):**
   - `listarPorProduto`: trocou o loop `for` (1 consulta por avaliador) por `avaliacaoRepository.listarUsuariosComCompraVerificada` (1 consulta única com `usuarioId IN (...)` e `DISTINCT`).
   - `listarPorComprador`: trocou `Promise.all(avaliacoes.map(...))` por `avaliacaoRepository.listarPedidosDosProdutos` (1 consulta única com `produtoId IN (...)`).
   - Projeções enxutas (`select`/`include` mínimo) em `listarPorProduto` e `listarPorLoja`, removendo carregamento completo de `produto` e `usuario`.
3. **Filtro em SQL e corte de `avaliacoes` em `produtoRepository.catalogoParaRecomendacao` e `listarTodos`:**
   - `catalogoParaRecomendacao` agora filtra `statusValidacao: "APROVADA"` no banco e omite `avaliacoes`.
   - `listarTodos(status?)` aplica `statusValidacao` no `WHERE`, aproveitando `idx_produto_pendente_validacao`.
   - `listarTecnicasDistintas` e `listarRegioesDistintas` filtram `statusValidacao: "APROVADA"`, alinhando-se ao índice parcial `idx_produto_catalogo_tecnica`.

---

## 5. Avaliação de Índices no PostgreSQL 17 (`database/sql/14_indices_catalogo_e_otimizacao.sql`)

Complementando os índices já criados em `04_create_indexes.sql`, `10_estrutura_modulo_ia.sql`, `12_indices_desempenho_consultas.sql` e `13_fila_eventos_pedido.sql`, avaliamos 4 candidatos com `EXPLAIN (ANALYZE, BUFFERS)` sobre a massa representativa de **40.014 produtos, 90.000 pedidos e 140.000 avaliações** (`docs/evidencias/card50/massa_representativa.sql`).

### 5.1. Índices implementados (ganho comprovado)

| Índice criado (`14_indices_catalogo_e_otimizacao.sql`) | Consulta beneficiada | Tempo antes → depois | Buffers antes → depois | Mudança de plano |
|---|---|---:|---:|---|
| `idx_produto_catalogo_preco` (`preco, id_produto DESC` parcial) | `GET /produtos?ordenar=menor-preco&limite=10` | **16,939 ms → 0,146 ms** (**116×**) | **899 → 12** (**-98,7%**) | `Seq Scan + top-N heapsort` → `Index Scan` (sem `Sort`) |
| `idx_produto_catalogo_tecnica` (`tecnica` parcial) | `GET /tecnicas` (`SELECT DISTINCT tecnica`) e filtro por técnica | **13,907 ms → 4,965 ms** (**2,80×**) | **896 → 26** (**-97,1%**) | `Seq Scan + HashAggregate + Sort` → `Index Only Scan` (`Heap Fetches: 0`) |

### 5.2. Candidatos descartados (sem ganho justificado)

| Candidato avaliado | Resultado no `EXPLAIN (ANALYZE, BUFFERS)` | Motivo do descarte |
|---|---|---|
| `produto (id_produto DESC) WHERE peca_unica ...` | `pk_produto` (`Index Scan Backward`) já atendia em `0,033 ms` (3 buffers) | Custo de escrita sem ganho relevante sobre a PK existente. |
| `pedido (fk_usuario_id_usuario, status, id_pedidos DESC)` | Planner manteve `idx_pedido_usuario` (`0,041 ms`, 2 buffers) | O índice existente por usuário já resolve seletivamente. |

---

## 6. Medição Comparativa: Com Cache vs. Sem Cache

- **Script reproduzível:** [`scripts/benchmark-cache-consultas.mjs`](../scripts/benchmark-cache-consultas.mjs) (HTTP *keep-alive*, `5` aquecimentos descartados + `30` repetições por endpoint/modo = **`360` amostras brutas** em [`docs/benchmark_cache_brutas.csv`](benchmark_cache_brutas.csv)).
- **Base e ambiente:** massa representativa (**40.014 produtos, 90.000 pedidos, 140.000 avaliações**) no PostgreSQL 17 (`origem-postgres`), Windows 11, `Intel Core i5-1135G7 @ 2.40GHz` (8 CPUs), Node.js `v24.19.0`, commit base `67629b0`.

| Endpoint | Sem cache (Mediana / P95) | Com cache `HIT` (Mediana / P95) | Throughput (`sem` → `com`) | Ganho (Speedup / Redução) |
|---|---:|---:|---:|---:|
| `GET /produtos?pagina=1&limite=10&ordenar=menor-preco` | 8,704 ms / 11,923 ms | **1,523 ms** / 2,635 ms | 114,9 → **656,7 req/s** | **5,72× (-82,5%)** |
| `GET /produtos?tecnica=Cerâmica&disponivel=true` | 8,755 ms / 13,879 ms | **0,991 ms** / 1,454 ms | 114,2 → **1.009,4 req/s** | **8,83× (-88,7%)** |
| `GET /produtos/2001` (detalhe público) | 12,180 ms / 15,289 ms | **0,729 ms** / 1,058 ms | 82,1 → **1.372,2 req/s** | **16,71× (-94,0%)** |
| `GET /categorias` | 3,348 ms / 4,392 ms | **0,906 ms** / 1,330 ms | 298,7 → **1.103,6 req/s** | **3,70× (-72,9%)** |
| `GET /tecnicas` | 83,900 ms / 92,292 ms | **0,715 ms** / 1,242 ms | 11,9 → **1.399,4 req/s** | **117,34× (-99,1%)** |
| `GET /indicadores` | 23,997 ms / 26,495 ms | **0,669 ms** / 1,074 ms | 41,7 → **1.495,4 req/s** | **35,87× (-97,2%)** |

> Todas as 180 requisições do modo `com_cache` retornaram `HTTP 200` com cabeçalho `X-Cache: HIT` (**0 consultas ao PostgreSQL** após o aquecimento), reduzindo a latência mediana entre **72,9% e 99,1%** (ganhos de **3,70× a 117,34×**).

---

## 7. Testes Automatizados e Reprodução

- **Suíte unitária dedicada:** [`backend/app/tests/cache-otimizacao.unit.test.ts`](../backend/app/tests/cache-otimizacao.unit.test.ts) (registrada em `.github/rastreabilidade-testes.json`), cobrindo TTL/expiração determinística, política LRU, clonagem defensiva, `BYPASS`, invalidação em todas as mutações (preço, estoque, criação de categoria, checkout, pagamento recusado com liberação de reserva), garantia de acesso direto ao banco nos fluxos críticos e eliminação de N+1 em avaliações.

```powershell
# 1. Compilar e rodar todos os testes unitários do backend
npm --prefix backend/app run build
npm --prefix backend/app run test:unit

# 2. Conferir rastreabilidade de testes (CI)
node .github/scripts/gestao-testes.mjs

# 3. Reproduzir benchmark HTTP com e sem cache (com PostgreSQL ativo)
# Subir backend com CACHE_HABILITADO=false:
node scripts/benchmark-cache-consultas.mjs --modo sem_cache
# Subir backend com CACHE_HABILITADO=true:
node scripts/benchmark-cache-consultas.mjs --modo com_cache --append
```
