# Revisão de Code Smell — Large Module (Divergent Change) e Long Method

**Commit de referência:** `b33614c` (`b33614c240827d45938f22f87ec6c702d6560cf7`)  
**Mensagem original do commit:** `corrige migracao de produto e refatora recomendacoes e testes`  
**Data do commit:** 22/11/2026  
**Responsável:** Carlos Henrique (`Carlos-HenriqueDev`)

> Este documento registra formalmente a classificação dos *code smells* tratados e a justificativa técnica das refatorações realizadas no commit `b33614c`, preservando o histórico compartilhado da branch `main` sem reescrita de commits.

---

## 1. Identificação

- **Módulos:** Backend (Node.js + Express + TypeScript) e Frontend (Next.js + TypeScript)
- **Arquivos refatorados:**
  - `backend/app/src/services/produto.service.ts` (+7 / -283 linhas)
  - `backend/app/src/services/recomendacao.service.ts` (novo módulo com 307 linhas)
  - `frontend/src/services/produtos.ts` (+91 / -76 linhas)
- **Code Smells identificados:**
  - **Backend:** **Large Module / Divergent Change** (módulo com baixa coesão e múltiplos eixos de mudança) e **Long Method** em `produtoService.recomendados()`
  - **Frontend:** **Long Function / Long Method** (função longa com mistura de responsabilidades) em `produtosService.recomendados()`
- **Técnicas aplicadas:**
  - **Backend:** **Extract Module / Service** (`recomendacaoService`) e **Extract Function** (`buscarReferencia`)
  - **Frontend:** **Extract Function** (`extrairListaRecomendados` e `normalizarProdutoSugerido`)

---

## 2. Code Smells identificados e problemas no código anterior

### 2.1. Backend — Large Module / Divergent Change e Long Method (`produto.service.ts`)

Antes do commit `b33614c`, o arquivo `backend/app/src/services/produto.service.ts` acumulava duas responsabilidades de domínio distintas no mesmo módulo:

1. **Gestão de catálogo e ciclo de vida do produto:** listagem, busca por ID, criação, atualização, inativação, controle de estoque e curadoria administrativa.
2. **Motor completo de recomendação e fallback:** constantes de configuração (`LIMITE_RECOMENDACAO_PADRAO`, `LIMITE_RECOMENDACAO_MAXIMO`, `PESOS_RECOMENDACAO`), helpers de normalização e comparação (`normalizarTexto`, `normalizarLimiteRecomendacao`, `atributosIguais`), mapeadores de contrato para IA e resposta (`paraItemCatalogoIA`, `paraProdutoRecomendado`), algoritmo de ranqueamento em estágios (`calcularScoreBaseline`, `recomendarBaseline`) e o método `produtoService.recomendados()`.

Além do acoplamento entre domínios no mesmo arquivo (**Large Module / Divergent Change**), o próprio método `produtoService.recomendados()` concentrava mais de 115 linhas (**Long Method**), misturando:
- normalização de entrada e limites;
- filtragem do catálogo aprovado e disponível;
- busca defensiva do produto de referência;
- atalho de destaques sem filtros;
- preparação de payload e chamada ao `modulo-ia`;
- fallback determinístico com `recomendarBaseline`.

### 2.2. Frontend — Long Function / Long Method (`produtos.ts`)

No arquivo `frontend/src/services/produtos.ts`, o método `produtosService.recomendados()` concentrava cerca de 80 linhas reunindo três preocupações diferentes:

1. **Transporte HTTP:** montagem dos parâmetros e chamada a `/produtos/recomendacoes`.
2. **Desempacotamento polimórfico da resposta:** suporte a três formatos possíveis (`Array`, `{ recomendados }` e `{ produtosRecomendados }`).
3. **Mapeamento e filtragem defensiva:** validação de campos obrigatórios (`id`, `nome`), filtro por `disponibilidade === "DISPONIVEL"`, resolução de imagem padrão, fallback de dados do artesão/região e conversão para `ProdutoSugerido`.

### Impactos na qualidade antes da refatoração

- **Baixa coesão:** alterações nas regras de recomendação ou na integração com o `modulo-ia` exigiam editar o mesmo serviço responsável por CRUD, estoque e curadoria de peças.
- **Manutenibilidade reduzida:** métodos extensos e com múltiplas camadas de transformação dificultavam localizar rapidamente onde ocorria uma regra de negócio versus um ajuste de formato.
- **Baixa testabilidade isolada:** no frontend, a lógica pura de extração e normalização estava presa dentro da função assíncrona que executa `http(...)`, dificultando o raciocínio isolado sobre casos de borda.
- **Risco de regressão (Divergent Change):** evoluções no algoritmo de ranqueamento ou nos pesos do baseline compartilhavam arquivo e contexto com operações críticas do artesão e do administrador.

---

## 3. Análise crítica e refatoração realizada

A decisão foi **REFATORAR** ambos os pontos mantendo o comportamento funcional e os contratos de entrada/saída inalterados.

### 3.1. Backend — Extração para `recomendacao.service.ts`

1. Toda a lógica de recomendação, constantes (`PESOS`, `LIMITE_PADRAO`, `LIMITE_MAXIMO`), helpers de pontuação/mapeamento e o algoritmo `recomendarBaseline` foram movidos de `produto.service.ts` para o serviço dedicado `backend/app/src/services/recomendacao.service.ts` (`recomendacaoService.recomendar`).
2. Dentro de `recomendacao.service.ts`, a busca defensiva pelo produto de referência foi isolada na função auxiliar `buscarReferencia(produtoId, porId)` (**Extract Function**).
3. Em `produto.service.ts`, `produtoService.recomendados(entrada)` e os tipos `FiltrosRecomendacao` e `FonteRecomendacao` foram preservados como fachada/reexportação delegando para `recomendacaoService.recomendar(entrada)`, evitando quebrar rotas ou chamadores existentes.

### 3.2. Frontend — Extração de funções puras em `produtos.ts`

1. Foi definido o tipo `RespostaBrutaRecomendacoes` para representar explicitamente os formatos aceitos da API.
2. A leitura polimórfica da lista retornada pela API foi extraída para a função pura `extrairListaRecomendados(res)`.
3. A validação e conversão de cada item para `ProdutoSugerido` foram extraídas para a função pura `normalizarProdutoSugerido(item)`.
4. O método `produtosService.recomendados()` passou a ter cerca de 20 linhas, resumindo-se a executar a requisição HTTP e encadear `extrairListaRecomendados(res).map(normalizarProdutoSugerido).filter(...)`.

---

## 4. Justificativa técnica

A refatoração é tecnicamente justificada pelos seguintes ganhos estruturais:

1. **Separação de responsabilidades (SRP / Alta coesão):** o serviço de produtos passa a tratar exclusivamente do domínio de catálogo e ciclo de vida das peças, enquanto `recomendacao.service.ts` encapsula o subdomínio de recomendação híbrida (IA + fallback baseline).
2. **Isolamento de eixos de mudança (eliminação de Divergent Change):** evoluções futuras no modelo de ranqueamento, nos pesos de atributos ou na comunicação com o `modulo-ia` ficam restritas a `recomendacao.service.ts`, sem tocar nas operações transacionais de produto.
3. **Legibilidade e clareza de intenção:** tanto `produtoService.recomendados()` (delegação explícita) quanto `produtosService.recomendados()` (orquestração linear + pipeline de transformação) passam a expor o fluxo principal de forma imediata, sem ruído de parsing inline.
4. **Testabilidade por funções puras:** ao separar `extrairListaRecomendados` e `normalizarProdutoSugerido` no frontend e `buscarReferencia` no backend, a lógica de transformação e fallback fica claramente delimitada e independente da camada de transporte.
5. **Segurança na entrega (preservação de contrato):** manter `produtoService.recomendados()` e os tipos reexportados em `produto.service.ts` garantiu zero impacto nas assinaturas esperadas pelas rotas e testes existentes.

---

## 5. Alterações complementares registradas no mesmo commit (`b33614c`)

Por contexto de entrega conjunta daquela correção, o commit `b33614c` também incluiu ajustes de banco e de confiabilidade da suíte de testes (independentes da refatoração dos *code smells* acima):

- **`database/sql/08_integracao_persistencia.sql`:** adição idempotente das colunas `sku`, `material`, `dimensoes`, `peso`, `certificado`, `informacoes_origem`, `prazo_producao_dias` e `capacidade_producao` na tabela `produto`, alinhando a carga SQL ao `schema.prisma` e corrigindo erro 500 ao listar peças no ambiente Docker Compose.
- **`backend/app/jest.unit.config.ts` e `backend/app/package.json`:** criação do script `test:unit` dedicado a testes unitários puros do backend sem dependência de PostgreSQL.
- **`frontend/jest.config.mjs` e `frontend/jest.api.config.mjs`:** inclusão de `modulePathIgnorePatterns: ["<rootDir>/.next/"]` para eliminar avisos de colisão de módulos do build Next.js.
- **`frontend/src/lib/http.ts` e `frontend/tests/unit/recomendacoes.test.tsx`:** supressão de logs HTTP em `NODE_ENV === "test"` e remoção da prop `unoptimized` no mock de `next/image`.
