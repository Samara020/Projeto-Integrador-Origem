# API Origem — Backend (Node + Express + TypeScript + Prisma)

API REST do marketplace de artesanato do Projeto Origem. Construída com Node.js, Express, TypeScript e Prisma ORM sobre PostgreSQL.

---

## Stack

| Camada | Tecnologia |
|--------|-----------|
| Runtime | Node.js 20+ |
| Framework | Express 4 |
| Linguagem | TypeScript 5 |
| ORM | Prisma 5 |
| Banco | PostgreSQL |
| Autenticação | JWT (jsonwebtoken) |
| Senhas | bcryptjs |
| Validação | Zod |
| Testes | Jest + Supertest |

## Documentação da API

Com o backend em execução, acesse:

- Swagger UI: `http://localhost:4000/docs`
- OpenAPI 3.1 JSON: `http://localhost:4000/openapi.json`

O documento cobre as rotas canônicas e os aliases legados do Express, com
autenticação Bearer, papéis, parâmetros, schemas, exemplos e respostas de erro.
As rotas também estão disponíveis sob `/api`. A API C# de demonstração é
independente e não faz parte deste documento. Consulte
[`docs/ContratoDeAPI.md`](../../docs/ContratoDeAPI.md) para convenções e
divergências funcionais conhecidas.

O motor oficial de AED é o módulo C++17 em [`aed/`](../../aed/). O backend pode
consumi-lo pelo serviço interno `src/services/aed-cli.service.ts`, que mantém
um processo `aed_cli` ativo e troca comandos/respostas em JSON Lines por
`stdin`/`stdout`. Compile-o na raiz com `make -C aed aed_cli`; o caminho padrão
é `aed/bin/aed_cli`, podendo ser substituído por `AED_CLI_PATH`. Esse processo
mantém estado apenas em memória; checkout e estoque transacional permanecem no
PostgreSQL.

---

## Variáveis de ambiente

Copie `.env.example` para `.env` e preencha os valores:

```env
DATABASE_URL="postgresql://usuario:senha@localhost:5432/origem_db?schema=public"
JWT_SECRET="chave_secreta_mude_em_producao"
JWT_EXPIRES_IN="7d"
PORT=4000
CORS_ORIGIN=http://localhost:3000
RECOMENDACAO_API_URL="http://localhost:3001"
RECOMENDACAO_API_KEY="origem-mockup-key"
RECOMENDACAO_TIMEOUT_MS=2000
```

| Variável | Descrição | Padrão |
|----------|-----------|--------|
| `DATABASE_URL` | String de conexão PostgreSQL | obrigatória |
| `JWT_SECRET` | Chave para assinar tokens JWT | obrigatória |
| `AUTO_SETUP_DB` | `true` cria tabelas e seed ao subir a API se o banco estiver vazio (só dev) | `false` |
| `DATABASE_URL_TEST` | Banco usado pelos testes (apagado a cada teste) | obrigatória p/ `npm test` |
| `JWT_EXPIRES_IN` | Expiração do token | `7d` |
| `PORT` | Porta da API | `4000` |
| `CORS_ORIGIN` | Origem permitida pelo CORS | `http://localhost:3000` |
| `RECOMENDACAO_API_URL` | URL do serviço de IA (`modulo-ia`, BentoML). Sem ela, usa baseline local | `""` |
| `RECOMENDACAO_API_KEY` | Chave enviada no cabeçalho `X-API-Key` ao `modulo-ia` | `origem-mockup-key` |
| `RECOMENDACAO_TIMEOUT_MS` | Timeout (ms) da chamada ao `modulo-ia` antes do fallback | `2000` |
| `AED_CLI_PATH` | Caminho para o executável persistente do motor AED em C++ | `aed/bin/aed_cli` |
| `FILA_PEDIDOS_INTERVALO_MS` | Intervalo de polling do worker da fila de pedidos (ms) | `2000` |
| `FILA_PEDIDOS_LOTE` | Quantidade máxima de eventos reivindicados por ciclo | `5` |
| `FILA_PEDIDOS_LEASE_MS` | Tempo de lock antes de recuperação após queda de worker (ms) | `30000` |
| `FILA_PEDIDOS_MAX_TENTATIVAS` | Limite máximo de tentativas antes de marcar evento como `FALHOU` | `3` |
| `FILA_PEDIDOS_BACKOFF_BASE_MS` | Base do backoff exponencial entre tentativas (ms) | `2000` |
| `FILA_PEDIDOS_BACKOFF_TETO_MS` | Teto do backoff exponencial (ms) | `60000` |

---

## Scripts

```bash
npm install                  # instala dependências
npx prisma generate          # gera o Prisma Client
npm run prisma:migrate:deploy # aplica migrações pendentes no banco
npm run prisma:migrate:status # verifica status das migrações
npm run dev                  # servidor de desenvolvimento (tsx watch)
npm run worker:dev           # worker da fila de eventos pós-pedido em desenvolvimento
npm run build                # compila TypeScript (tsc)
npm start                    # inicia em produção (node dist/index.js)
npm run worker               # inicia o worker dedicado (node dist/worker.js)
npm test                     # roda suíte de testes (Jest, --runInBand)
npm run test:watch           # testes em modo watch
```

---

## Banco de dados

A estrutura do banco é modelada de acordo com as especificações relacionais em `database/sql/` e versionada através de migrações do Prisma em `prisma/migrations/`.

### Migrações

- A migração inicial `20261108120000_init_database` estrutura o banco de dados completo:
  - 14 tabelas com chaves primárias, estrangeiras e restrições `UNIQUE`;
  - Restrições `CHECK` de integridade (CPF, preços, quantidades e notas);
  - 12 índices de desempenho nas chaves estrangeiras (`idx_*`);
  - Triggers e funções de integridade (`validar_estoque_peca_unica`, `validar_produto_peca_unica`, `baixar_estoque`).

Comandos de migração:
```bash
npm run prisma:migrate:deploy # aplica migrações pendentes
npm run prisma:migrate:status # verifica status das migrações
npm run prisma:migrate:dev    # cria e aplica novas migrações em desenvolvimento
```

Para popular dados de desenvolvimento:
- Carga de dados reais: execute `database/sql/05_seed_dados_reais.sql` (ou ative `AUTO_SETUP_DB=true`).

### Persistência e convenções do esquema SQL

As extensões de persistência da Avaliação 2 são aplicadas pelos scripts SQL idempotentes em `database/sql/` (`07_suporte_exclusao_logica_produto.sql`, `08_integracao_persistencia.sql` e `09_versao_sessao_usuario.sql`), conforme o `ADR-001`:

| Recurso | Tratamento |
|---|---|
| Tickets de suporte e mensagens | persistidos no PostgreSQL (`ticket`, `ticket_mensagem`) |
| Validação de produto / selo | persistidos no PostgreSQL (`produto.status_validacao`, `selo_ativo`, `justificativa_validacao`, `enviado_em`, `decidido_em`, `decidido_por_id`) |
| Moderação de avaliações | persistida no PostgreSQL (`avaliacao.status`, `motivo`, `sinalizada_em`, `moderada_em`) |
| Personalizações e recuperação de senha | persistidas no PostgreSQL (`personalizacao`, `recuperacao_senha`) |
| `sku`, `material`, `dimensoes`, `peso`, `certificado`, `informacoes_origem`, `prazo_producao_dias`, `capacidade_producao` | persistidos em `produto` (`08_integracao_persistencia.sql`) |
| Código de rastreio | gravado em `historico_pedido.observacao` (`Rastreio: <código>`) |
| Endereço de entrega | exige bairro, cidade e CPF; sem eles no checkout, usa valores neutros |

IDs são `INTEGER` no banco e saem como **string** na API (`middleware/ids-texto.ts`), conforme o contrato.

### Testes

Os testes apagam todas as tabelas, por isso usam um banco próprio. Defina `DATABASE_URL_TEST` (diferente de `DATABASE_URL`) apontando para um banco criado com os scripts `01`, `02` e `04`.

---

## Autenticação

A API usa JWT em header `Authorization: Bearer <token>`.

### Middleware de papel

| Middleware | Papéis permitidos |
|------------|-------------------|
| `autenticar` | qualquer usuário autenticado |
| `compradorApenas` | `COMPRADOR` |
| `artesaoApenas` | `ARTESAO` |
| `adminApenas` | `ADMINISTRADOR` |

### Papéis (contrato)

`COMPRADOR`, `ARTESAO`, `ADMINISTRADOR`

---

## Endpoints

### Catálogo (público)

`GET /categorias`

Lista categorias disponíveis.

**Resposta:** array de `{ id, nome, descricao? }`

---

### Produtos

`GET /produtos`

Lista produtos aprovados com envelope paginado.

**Query params:**
- `termo` — busca por nome (ignora acento/maiúscula)
- `categoria` — filtro por nome da categoria
- `tecnica` — filtro por técnica
- `regiao` — filtro por origem/região
- `precoMax` — preço máximo (inclusivo)
- `avaliacaoMin` — avaliação mínima
- `disponivel` — `true` para só disponíveis
- `pecaUnica` — `true` para só peças únicas
- `ordenar` — `menor-preco` \| `maior-preco`
- `pagina` — padrão 1
- `limite` — padrão 10, máximo 50

**Resposta:**
```json
{
  "total": 42,
  "pagina": 1,
  "limite": 10,
  "itens": [
    {
      "id": "uuid",
      "nome": "Vaso Cerâmica Raízes",
      "preco": 160,
      "imagemPrincipal": "/produtos/vaso.jpg",
      "artesao": { "id": "uuid", "nome": "Zefa do Pajeú" },
      "seloAtivo": true,
      "regiao": { "id": "zona-da-mata", "nome": "Zona da Mata" },
      "modalidadeProducao": "PRONTA_ENTREGA",
      "disponibilidade": "DISPONIVEL"
    }
  ]
}
```

`GET /produtos/:id`

Detalhe completo de um produto.

**Resposta:** `{ id, nome, preco, descricao, imagens[], categoria: {id, nome}, tecnica, estoque, totalAvaliacoes, dimensoes, material, regiao: {id, nome}, artesao: {id, nome, loja}, modalidadeProducao, seloAtivo, disponibilidade }`

**Erros:** `404` se não encontrado.

`GET /produtos/recomendacoes?produtoId=<id>`

Produtos recomendados da mesma categoria (exclui o próprio produto).

**Resposta:** `{ produtosRecomendados: [{ id, nome, preco, imagemPrincipal, tecnica }] }`

`GET /produtos/comparar?ids=id1,id2,...`

Lista de produtos para comparação.

**Resposta:** `{ produtosComparados: [{ id, nome, preco, tecnica }] }`

---

### Criação de produto (artesão)

`POST /produtos` — `autenticar` + `artesaoApenas`

**Body (Zod):**
```json
{
  "nome": "string (mín. 2)",
  "descricao": "string?",
  "categoria": "string (nome da categoria)",
  "tecnica": "string",
  "origem": "string",
  "preco": "number (> 0)",
  "modalidadeProducao": "PECA_UNICA \| PRONTA_ENTREGA \| SOB_ENCOMENDA",
  "estoque": "number (int >= 0)",
  "prazoProducaoDias": "number?",
  "capacidadeProducao": "number?",
  "imagens": "string[] (URLs)",
  "sku": "string?",
  "material": "string?",
  "dimensoes": "string?",
  "peso": "number?",
  "informacoesOrigem": "string?",
  "certificado": "string?"
}
```

**Resposta (201):** `{ id, sku, statusValidacao, criadoEm }`

**Erros:** `401` (não autenticado), `403` (não é artesão), `400` (validação Zod)

---

### Gerenciamento do próprio artesão

`PUT /produtos/:id` — `autenticar` + `artesaoApenas`

Atualiza produto próprio. `403` se o produto não pertencer à loja do usuário.

> **Validação de estoque:** O endpoint validade estoque disponível **antes** de qualquer escrita no banco. Se o payload indicar `estoque` negativo, a resposta é **400** e **nenhum dado é alterado** (preço e estoque permanecem inalterados - escrita atômica/rollback).

`DELETE /produtos/:id` — `autenticar` + `artesaoApenas`

Inativa produto (define estoque 0). `403` se não for dono.

`GET /artesao/pecas` — `autenticar` + `artesaoApenas`

Lista peças do artesão logado.

**Query:** `?situacao=ESTOQUE_BAIXO` filtra estoque < 5.

`PUT /artesao/pecas/:id/estoque` — `autenticar` + `artesaoApenas`

Atualiza estoque de uma peça própria.

---

### Validação de origem (admin)

`GET /admin/produtos/pendentes` — `autenticar` + `adminApenas`

Lista peças pendentes de validação.

**Query:** `?status=PENDENTE\|APROVADA\|REPROVADA`

**Resposta:** `{ total, itens: [{ id, nome, imagemPrincipal, artesao: {id, nome}, tecnica, regiao, enviadoEm, informacoesOrigem, certificado, statusValidacao, justificativa, decididoEm }] }`

`PUT /admin/produtos/:id/validacao` — `autenticar` + `adminApenas`

Aprova ou reprova uma peça.

**Body:** `{ status: "APROVADA" \| "REPROVADA", justificativa: "string" }`

Regras: reprovação exige justificativa com ≥ 10 caracteres; segunda decisão na mesma peça retorna `409`.

---

### Pedidos

`POST /pedidos/checkout` — `autenticar` + `compradorApenas`

Finaliza compra a partir do carrinho do comprador.

**Body:** `{ enderecoEntrega: { cep, rua, numero } }`

**Resposta (201):** `{ pedidoId, status, valorTotal }`

Requisito: o comprador deve ter um carrinho com itens. `400` se carrinho vazio.

`GET /pedidos/comprador/pedidos` — `autenticar` + `compradorApenas`

Lista pedidos do comprador logado.

**Resposta:** `{ pedidos: [{ id, status, valorTotal, criadoEm, itens: [{ produtoId, nome, imagemPrincipal, quantidade, precoUnitario }] }] }`

`GET /pedidos/artesao/pedidos` — `autenticar` + `artesaoApenas`

Lista pedidos recebidos pelo artesão (peças da sua loja).

**Resposta:** `{ pedidosRecebidos: [{ id, criadoEm, statusProducao, comprador: { nome, local }, itens: [...], valorTotal, proximaAcao, codigoRastreio }] }`

`PUT /pedidos/artesao/pedidos/:id/status` — `autenticar` + `artesaoApenas`

Atualiza status de um pedido recebido.

**Body:** `{ status: "string", codigoRastreio?: "string" }`

`GET /notificacoes`, `GET /pedidos/notificacoes` e `GET /pedidos/:id/notificacoes` (e aliases `/api/*`) — `autenticar`

Lista notificações persistidas (`IN_APP`) geradas pelo worker assíncrono para o usuário autenticado (comprador ou artesão). Em `/pedidos/:id/notificacoes`, exige vínculo com o pedido (`404` se inexistente, `403` para terceiros, `401` sem token) e retorna apenas as notificações do destinatário autenticado.

**Resposta (200):** `{ notificacoes: [{ id, eventoId, pedidoId, destinatarioTipo, canal, assunto, mensagem, status, lida, enviadaEm }] }`

---

### Respostas de erro

Todas as respostas de erro seguem o formato:

```json
{ "mensagem": "texto para o usuário" }
```

| Status | Significado |
|--------|-------------|
| `400` | Erro de validação ou regra de negócio |
| `401` | Não autenticado |
| `403` | Sem permissão para o papel/recurso |
| `404` | Recurso não encontrado |
| `409` | Conflito (decisão já tomada, item duplicado) |
| `429` | Limite de requisições |
| `500` | Erro interno do servidor |
| `507` | Sem espaço para gravar no navegador (apenas Fake API) |

---

## Modelo de dados (Prisma)

Principais modelos em `prisma/schema.prisma`:

| Modelo | Descrição |
|--------|-----------|
| `Usuario` | Usuário do sistema (papel: COMPRADOR, ARTESAO, ADMINISTRADOR) |
| `Categoria` | Categoria de produto |
| `Loja` | Loja do artesão (1:1 com Usuario) |
| `Produto` | Peça artesanal (pertence a Categoria e Loja) |
| `Imagem` | Imagens do produto |
| `Estoque` | Controle de estoque (1:1 com Produto) |
| `Carrinho` | Carrinho de compras (1:1 com Usuario) |
| `ItemCarrinho` | Item do carrinho |
| `EnderecoEntrega` | Endereço de entrega do usuário |
| `Pedido` | Pedido de compra |
| `ItemPedido` | Item do pedido |
| `Pagamento` | Pagamento (1:1 com Pedido) |
| `Avaliacao` | Avaliação de produto |
| `Ticket` | Ticket de suporte |
| `MensagemTicket` | Mensagem do ticket |
| `PerfilAdmin` | Perfil do administrador |

---

## Testes

```bash
npm test
```

Os testes usam Jest + Supertest e rodam em sequência (`--runInBand`) para evitar conflitos de banco. Eles requerem um banco PostgreSQL acessível via `DATABASE_URL` (ou `DATABASE_URL_TEST` se definida).

Estrutura:
- `tests/setup.ts` — aplica migrações e desconecta o Prisma
- `tests/produtos.test.ts` — endpoints de produtos (listar, detalhar, criar, filtrar, comparar, recomendar)
- `tests/pedidos.test.ts` — endpoints de pedidos (checkout, listar comprador, listar artesão, atualizar status)

---

## Estrutura de pastas

```
src/
  index.ts              # Cria e exporta a app Express
  config.ts             # Porta e CORS
  lib/
    prisma.ts           # Cliente Prisma singleton
    jwt.ts              # Utilitários de token JWT
  middleware/
    auth.ts             # Autenticação e controle de papel
    error.ts            # Tratamento padronizado de erros (ErroApp)
  routes/
    index.ts            # Monta todas as rotas
    auth.routes.ts
    produtos.routes.ts
    artesao.routes.ts
    carrinho.routes.ts
    pedidos.routes.ts
    pagamentos.routes.ts
    avaliacoes.routes.ts
    suporte.routes.ts
    painel.routes.ts
    catalogo.routes.ts
    demo.routes.ts
  controllers/
    *.controller.ts
  services/
    *.service.ts
  repositories/
    *.repository.ts
prisma/
  schema.prisma         # Modelo de dados
  migrations/           # Migrações versionadas SQL
```

---

## Integração com o frontend

O frontend consome esta API através de `src/lib/http.ts` (axios), que lê `NEXT_PUBLIC_API_URL`. Quando definida, aponta para esta API (ex: `http://localhost:4000`); quando não definida, usa a Fake API em `/api`.

Os nomes de campo da API seguem o `docs/ContratoDeAPI.md` (`nome`, `preco`, `imagemPrincipal`, `seloAtivo`, `regiao`, `disponibilidade`, etc.).
