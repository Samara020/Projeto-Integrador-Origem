### Isso não é o resultado definitivo do contrato de API

# Modelo de Contrato de API Completo - Sistema Origem

Este documento estabelece o contrato de API RESTful completo para o **Sistema Origem**, contemplando os fluxos transacionais, carrinho, pedidos, pagamentos, avaliações, suporte e painéis de gestão conforme o backlog priorizado do projeto.

---

## Especificação executável (Swagger)

Além deste documento, a API **Node.js/Express** publica uma especificação
OpenAPI 3.1 gerada em tempo de execução a partir das operações descritas em
[`backend/app/src/openapi.ts`](../backend/app/src/openapi.ts) e dos schemas
compartilhados em [`backend/app/src/schemas/api.schemas.ts`](../backend/app/src/schemas/api.schemas.ts).

Com o backend em execução:

- Swagger UI: `http://localhost:4000/docs`
- Documento OpenAPI em JSON: `http://localhost:4000/openapi.json`

As duas rotas também respondem sob o prefixo `/api`.

---

## 1. Padrões Gerais da API

- **Base URL:** no serviço Express local, as rotas abaixo estão disponíveis na raiz e sob `/api`; no domínio público da Vercel, use o prefixo `/api`, por exemplo `POST /api/pedidos/checkout`. Os exemplos abaixo omitem esse prefixo para facilitar o uso local. O rewrite público encaminha `/api/*` ao backend.
- **Formato de Requisição/Resposta:** `application/json` (IDs inteiros do PostgreSQL são serializados como `string` pelo middleware `idsComoTexto`).
- **Autenticação:** Bearer Token (JWT) via cabeçalho `Authorization: Bearer <token>` para rotas protegidas.
- **Códigos de Status HTTP Padrão:**
  - `200 OK`: Sucesso na requisição.
  - `201 Created`: Recurso criado com sucesso.
  - `400 Bad Request`: Dados inválidos ou ausentes.
  - `401 Unauthorized`: Falha de autenticação (não logado).
  - `402 Payment Required`: Pagamento simulado recusado ou expirado.
  - `403 Forbidden`: Acesso negado por falta de permissão (RBAC).
  - `404 Not Found`: Recurso não encontrado.
  - `409 Conflict`: Conflito de estado ou estoque insuficiente.
  - `429 Too Many Requests`: Bloqueio temporário por tentativas de login.
  - `500 Internal Server Error`: Erro interno no servidor.

Erros de aplicação usam `{ "mensagem": "..." }`; erros de validação podem
incluir `erros` com detalhes por campo. Não exponha tokens ou dados pessoais
em exemplos e registros de evidência.

### Protocolos entre componentes

| Origem → destino | Protocolo e formato | Uso e justificativa |
|---|---|---|
| Navegador/frontend → API Node | HTTP/REST, JSON e HTTPS fora do ambiente local | Compatibilidade ampla com clientes web; respostas stateless, autenticação Bearer e erros HTTP padronizados. |
| Backend → módulo de IA | HTTP/REST, JSON | Isola o serviço Python e seu processamento paralelo; timeout e fallback preservam a disponibilidade do fluxo transacional. |
| Backend → motor AED C++ | IPC local por `stdin`/`stdout`, JSON Lines (uma requisição e uma resposta JSON por linha) | Evita uma segunda API de rede e permite reutilizar o módulo C++ oficial. Um processo persistente mantém o estado em memória; o adaptador serializa comandos para correlacionar respostas. Configure `AED_CLI_PATH` para substituir `aed/bin/aed_cli`. |
| Backend → PostgreSQL | TCP, protocolo PostgreSQL por Prisma | Transações ACID, bloqueios e restrições do banco protegem estoque, pedidos e outbox entre processos. |
| Worker → fila de eventos PostgreSQL | TCP, protocolo PostgreSQL | A outbox durável e leases/fencing permitem recuperação e coordenação de múltiplas instâncias sem depender de uma fila volátil. |
| API demonstrativa .NET → consumidor | `Channel<MensagemPedido>` limitado em memória, com `BackgroundService` | Desacopla produtor e consumidor para demonstrar concorrência e contrapressão; não oferece durabilidade e não substitui a fila PostgreSQL do backend real. |
| Backend → servidor de e-mail | SMTP | Protocolo interoperável de entrega; timeout evita bloquear indefinidamente operações de autenticação. |

O adaptador do AED é um serviço interno do backend, não um endpoint público.
Ele deve ser usado para operações locais de catálogo/estoque compatíveis com o
escopo do módulo; checkout e estoque transacional da aplicação permanecem sob
a autoridade do PostgreSQL. O processo C++ mantém estado somente durante sua
execução e não substitui a persistência do marketplace.

---

## 2. Endpoints por Módulo / Histórias de Usuário

### 2.1. Módulo: Identidade, Segurança e Acesso (HU-01)

#### POST /auth/register
Cadastra um novo usuário no sistema. Valida tipos, `nome` não vazio com pelo menos 2 caracteres após `trim`, formato de `email`, `senha` com mínimo de 8 caracteres (armazenada exclusivamente com hash `bcrypt` custo 12) e `papel` válido.

```json
{
  "nome": "João Comprador",
  "email": "joao@comprador.com",
  "senha": "senhaSegura123",
  "papel": "COMPRADOR"
}
```
*Response (201 Created):*
```json
{
  "id": "101",
  "nome": "João Comprador",
  "email": "joao@comprador.com",
  "papel": "COMPRADOR",
  "criadoEm": "2026-09-03T21:00:00Z",
  "token": "<jwt>",
  "tipo": "Bearer",
  "usuario": { "id": "101", "nome": "João Comprador", "papel": "COMPRADOR" }
}
```

Para `"papel": "ADMINISTRADOR"`, o corpo leva também `"codigoConvite"`. Sem código válido, a resposta é `403 Forbidden` com `{ "mensagem": "Código de convite inválido." }`. E-mail já cadastrado retorna `400` com `{ "mensagem": "Já existe uma conta com esse e-mail." }`. Comprador e artesão não precisam enviar o código.

#### POST /auth/login
Autentica o usuário e emite o token de sessão JWT.

```json
{
  "email": "joao@comprador.com",
  "senha": "senhaSegura123"
}
```
*Response (200 OK):*
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsIn...",
  "tipo": "Bearer",
  "usuario": {
    "id": "101",
    "nome": "João Comprador",
    "papel": "COMPRADOR"
  }
}
```

> Tokens emitidos pelo backend incluem `sv`, versão monotônica da sessão. O
> middleware exige `sv` igual à versão atual. Tokens legados sem `sv` são
> rejeitados quando emitidos antes da invalidação; se a versão atual for maior
> que `1`, também são rejeitados os emitidos exatamente no segundo da
> invalidação.
>
> **Proteção contra força bruta (HU-01 / TC11):** tentativas inválidas
> consecutivas são persistidas na tabela `tentativa_login`. Após `5` falhas
> seguidas para o mesmo e-mail, novas tentativas retornam `429 Too Many Requests`
> com cabeçalho `Retry-After` (padrão: bloqueio de `15` minutos; limites configuráveis). Um login
> bem-sucedido antes do limite ou após a expiração do bloqueio zera o contador. Logout e expiração natural continuam válidos.

#### POST /auth/logout
Encerra a sessão ativa e revoga imediatamente o token JWT apresentado no cabeçalho `Authorization: Bearer <token>`. Qualquer requisição subsequente utilizando o mesmo token retorna `401 Unauthorized` até sua expiração natural.

*Response (200 OK):*
```json
{
  "mensagem": "Sessão encerrada com sucesso."
}
```

#### POST /auth/recuperar-senha
Solicita o envio de instrução/token para redefinição de senha.

```json
{
  "email": "joao@comprador.com"
}
```
*Response (200 OK):*
```json
{
  "mensagem": "Se o e-mail estiver cadastrado, enviamos as instruções para redefinição de senha."
}
```

> Em produção e development, o token de recuperação trafega apenas pelo e-mail,
> no link com validade de 15 minutos, ou pela entrada manual do código. A
> resposta não contém segredo e o backend não registra link nem código em log.
> Somente no servidor descartável de teste (`NODE_ENV=test` e
> `ORIGEM_TEST_SERVER=1`), quando o e-mail existe, a resposta inclui
> `tokenRecuperacao` e o alias `token` com o mesmo valor para o reteste
> automatizado. O frontend consome o `token` da URL (`?token=...`) ou o código
> colado pelo usuário.

#### POST /auth/redefinir-senha
Define uma nova senha a partir do token de recuperação emitido para o usuário. A nova senha passa a ser armazenada com hash `bcrypt` custo 12.

```json
{
  "token": "tok_recuperacao_123",
  "novaSenha": "novaSenhaSegura123"
}
```
*Response (200 OK):*
```json
{
  "mensagem": "Senha redefinida com sucesso."
}
```
*Erros:* `400 Bad Request` quando o token ou a nova senha (mínimo 8 caracteres) forem inválidos; `401 Unauthorized` quando o token de recuperação estiver expirado ou já utilizado.

---

### 2.2. Módulo: Gestão de Produtos e Artesãos (HU-02, HU-11, HU-12)

#### POST /produtos
Cadastra uma nova peça artesanal (Exclusivo para papel `ARTESAO`).

```json
{
  "nome": "Vaso de Cerâmica Marajoara",
  "descricao": "Peça modelada à mão utilizando técnicas ancestrais.",
  "categoria": "Cerâmica",
  "tecnica": "Modelagem manual",
  "origem": "Belém, PA",
  "preco": 350.00,
  "modalidadeProducao": "PECA_UNICA",
  "estoque": 1,
  "prazoProducaoDias": null,
  "capacidadeProducao": null,
  "imagens": ["https://storage.sistemaorigem.com/img1.jpg"]
}
```
*Response (201 Created):*
```json
{
  "id": "prd_201",
  "statusValidacao": "PENDENTE",
  "criadoEm": "2026-09-03T21:10:00Z"
}
```

> Lacuna acordada para a tela "Cadastro de peça" do painel do artesão: a peça
> precisa de `sku`, `material`, `dimensoes`, `peso`, `certificado` e
> `informacoesOrigem`, e a resposta devolve o `sku` gerado.

> **Persistência obrigatória:** `sku`, `peso`, `dimensoes`, `certificado`,
> `informacoesOrigem` são gravados em `create`/`update`/`list` e retornados
> em `GET /produtos`, `GET /produtos/:id` e listagens. Campos `pendentes`
> também devolvem esses dados sem substituí-los por `descricao`/`null`.

> **Schema & Migration:** Coluna `peso` `DECIMAL(10,2)` `NOT NULL DEFAULT 0`,
> backfill via migration `20261120160000_backfill_peso_not_null`. Migração
> versionada no `prisma/migrations/` do banco descartável `origem_audit` (:55432).
> As respostas serializam `peso` como `number`, nunca como string `Decimal`.

```json
{
  "nome": "Luminária Mandacaru",
  "descricao": "Peça modelada e vazada à mão, inspirada na luz do sertão.",
  "categoria": "Casa e decoração",
  "tecnica": "Cerâmica manual",
  "material": "Barro vermelho, pigmento natural",
  "dimensoes": "28 × 18 × 18 cm",
  "peso": 1.2,
  "origem": "Caruaru, Pernambuco · tradição familiar desde 1987",
  "preco": 145.00,
  "modalidadeProducao": "PECA_UNICA",
  "estoque": 8,
  "informacoesOrigem": "Caruaru, Pernambuco · tradição familiar desde 1987",
  "certificado": "certificado_luminaria.pdf",
  "imagens": ["https://storage.sistemaorigem.com/img1.jpg"]
}
```
*Response (201 Created):*
```json
{
  "id": "prd_201",
  "sku": "ORG-LUM-014",
  "statusValidacao": "PENDENTE",
  "criadoEm": "2026-09-03T21:10:00Z"
}
```

#### PUT /produtos/{id}
Atualiza os dados de uma peça existente (Exclusivo para o artesão dono da peça).

> **Validação de estoque:** O endpoint validade estoque disponível **antes** de qualquer escrita no banco. Se o payload indicar `estoque` negativo, a resposta é **400** e **nenhum dado é alterado** (preço e estoque permanecem inalterados - escrita atômica/rollback).

```json
{
  "preco": 380.00,
  "descricao": "Peça modelada à mão, edição atualizada."
}
```
*Response (200 OK):*
```json
{
  "id": "prd_201",
  "preco": 380.00,
  "atualizadoEm": "2026-09-03T21:15:00Z"
}
```

#### DELETE /produtos/{id}
Inativa/Remove uma peça do catálogo.

*Response (200 OK):*
```json
{
  "mensagem": "Produto inativado com sucesso."
}
```

#### GET /artesao/pecas
Lista as peças do artesão autenticado com os dados que a tela "Gestão de estoque"
mostra: SKU, quantidade em estoque e situação do anúncio.
*(Exemplo: `GET /artesao/pecas?situacao=ESTOQUE_BAIXO`)*

*Response (200 OK):*
```json
{
  "total": 1,
  "pagina": 1,
  "limite": 20,
  "contagem": { "ATIVO": 18, "INATIVO": 3, "ESGOTADO": 3, "ESTOQUE_BAIXO": 0 },
  "itens": [
    {
      "id": "prd_201",
      "nome": "Luminária Mandacaru",
      "sku": "ORG-LUM-014",
      "imagemPrincipal": "https://storage.sistemaorigem.com/img1.jpg",
      "estoque": 8,
      "situacao": "ATIVO"
    }
  ]
}
```

> `contagem` vem junto do envelope para os filtros da tela ("Todos", "Ativos",
> "Inativos", "Esgotados") mostrarem o total de cada situação, mesmo com um
> filtro aplicado.

#### PUT /artesao/pecas/{id}/estoque
Atualiza a quantidade em estoque ou pausa a venda da peça.

```json
{
  "estoque": 2,
  "situacao": "ATIVO"
}
```
*Response (200 OK):*
```json
{
  "id": "prd_201",
  "estoque": 2,
  "situacao": "ATIVO"
}
```

---

### 2.3. Módulo: Validação de Origem e Autenticidade (HU-03)

#### GET /admin/produtos/pendentes
Lista todas as peças aguardando auditoria de origem (Exclusivo para `ADMINISTRADOR`).

*Response (200 OK):*
```json
{
  "total": 1,
  "itens": [
    {
      "id": "prd_201",
      "nome": "Vaso de Cerâmica Marajoara",
      "artesao": { "id": "usr_948", "nome": "Maria Silva" }
    }
  ]
}
```

> Lacuna (frontend): a tela de validação precisa filtrar a fila e mostrar o que
> foi decidido. `GET /admin/produtos/pendentes` aceita `?status=PENDENTE|APROVADA|REPROVADA`
> (sem o parâmetro, devolve todas, da mais recente para a mais antiga) e cada item
> ganha estes campos:
>
> - `imagemPrincipal` (lacuna, frontend): foto principal da peça.
> - `tecnica` (lacuna, frontend) e `regiao` (lacuna, frontend): nomes, não ids.
> - `enviadoEm` (lacuna, frontend): data de envio para análise, ISO 8601.
> - `informacoesOrigem` (lacuna, frontend) e `certificado` (lacuna, frontend, `null` quando não enviado).
> - `statusValidacao` (lacuna, frontend): `PENDENTE`, `APROVADA` ou `REPROVADA`.
> - `justificativa` (lacuna, frontend), `decididoPorId` (lacuna, frontend) e `decididoEm` (lacuna, frontend): `null` enquanto pendente; `decididoPorId` identifica o administrador responsável pela decisão.

#### PUT /admin/produtos/{id}/validacao
Analisa e altera o status de validação de origem e autenticidade da peça.

```json
{
  "status": "APROVADA",
  "justificativa": "Evidências e rastreabilidade documental validadas com sucesso."
}
```
*Response (200 OK):*
```json
{
  "id": "prd_201",
  "statusValidacao": "APROVADA",
  "seloAtivo": true
}
```

---

### 2.4. Módulo: Vitrine, Catálogo e Busca Avançada (HU-04, HU-06, HU-25)

#### GET /produtos
Retorna o catálogo de peças aprovadas e ativas com suporte a paginação e filtros combinados (`termo`, `categoria`, `tecnica`, `regiao`, `origem`, `disponivel`, `destaque`, `precoMax`, `pecaUnica`, `avaliacaoMin`, `ordenar`, `pagina`, `limite` até 50).
*(Exemplo: `GET /produtos?termo=ceramica&categoria=Artesanato&origem=Caruaru&pagina=1&limite=10`)*

> `termo` procura no nome da peça, na técnica, na categoria, na origem (cidade), no nome da
> loja e no nome do artesão, sem diferenciar maiúscula nem acento (`ceramica` acha
> `Cerâmica`). Com mais de uma palavra, todas precisam aparecer, em qualquer desses campos
> (`vaso caruaru`). Não procura na descrição. Peça esgotada não aparece na busca.

Rotas auxiliares públicas da vitrine: `GET /categorias`, `GET /tecnicas`, `GET /regioes` e `GET /indicadores`.

*Response (200 OK):*
```json
{
  "total": 1,
  "pagina": 1,
  "limite": 10,
  "itens": [
    {
      "id": "prd_201",
      "nome": "Vaso de Cerâmica Marajoara",
      "preco": 380.00,
      "imagemPrincipal": "https://storage.sistemaorigem.com/img1.jpg",
      "artesao": { "id": "usr_948", "nome": "Maria Silva" },
      "seloAtivo": true
    }
  ]
}
```

#### GET /produtos/{id}
Retorna informações detalhadas de uma peça específica e dados do artesão. A rota
é pública apenas para peças aprovadas, não pausadas e não excluídas; peças
pendentes, reprovadas, pausadas ou excluídas retornam `404`. A edição e a
consulta do próprio catálogo do artesão usam rotas autenticadas separadas.

*Response (200 OK):*
```json
{
  "id": "prd_201",
  "nome": "Vaso de Cerâmica Marajoara",
  "preco": 380.00,
  "statusValidacao": "APROVADA",
  "modalidadeProducao": "PECA_UNICA",
  "seloAtivo": true,
  "artesao": {
    "id": "usr_948",
    "nome": "Maria Silva",
    "loja": "Ateliê Raízes da Arte"
  }
}
```

#### GET /produtos/comparar?ids=prd_201,prd_202
Compara atributos técnicos e de origem entre duas ou mais peças.

*Response (200 OK):*
```json
{
  "produtosComparados": [
    { "id": "prd_201", "nome": "Vaso A", "preco": 380.00, "tecnica": "Manual" },
    { "id": "prd_202", "nome": "Vaso B", "preco": 420.00, "tecnica": "Torno" }
  ]
}
```

---

### 2.5. Módulo: Perfis de Lojas e Artesãos (HU-07)

#### GET /artesaos/{id}/perfil
Retorna o perfil público e a vitrine de produtos de um artesão.

*Response (200 OK):*
```json
{
  "id": "usr_948",
  "nome": "Maria Silva",
  "nomeLoja": "Ateliê Raízes da Arte",
  "biografia": "Trabalhos em cerâmica regional.",
  "regiao": "Belém, PA",
  "produtos": [
    { "id": "prd_201", "nome": "Vaso de Cerâmica Marajoara", "preco": 380.00 }
  ]
}
```

#### GET /artesao/perfil
Retorna os dados de edição do perfil do artesão autenticado, incluindo o que
não é público: contato, redes sociais, certificações e dados bancários.

*Response (200 OK):*
```json
{
  "nomeArtistico": "Ana Pereira Cerâmica",
  "regiao": "Caruaru, PE",
  "biografia": "Minha cerâmica nasce do barro do Agreste e das memórias da minha família.",
  "tecnicas": ["Cerâmica", "Modelagem manual", "Pintura mineral"],
  "foto": "https://storage.sistemaorigem.com/ana.jpg",
  "fotoCapa": "https://storage.sistemaorigem.com/ana-capa.jpg",
  "contato": { "telefone": "(81) 99999-2210", "redesSociais": "@anapereiraceramica" },
  "certificacoes": ["Selo Artesanato de Pernambuco"],
  "dadosBancarios": "Banco 260 · Ag. 0001 · •••• 4821"
}
```

#### PUT /artesao/perfil
Salva os dados de edição do perfil do artesão autenticado.

```json
{
  "nomeArtistico": "Ana Pereira Cerâmica",
  "regiao": "Caruaru, PE",
  "biografia": "Minha cerâmica nasce do barro do Agreste.",
  "tecnicas": ["Cerâmica"],
  "contato": { "telefone": "(81) 99999-2210", "redesSociais": "@anapereiraceramica" },
  "certificacoes": ["Selo Artesanato de Pernambuco"],
  "dadosBancarios": "Banco 260 · Ag. 0001 · •••• 4821"
}
```
*Response (200 OK):*
```json
{
  "nomeArtistico": "Ana Pereira Cerâmica",
  "atualizadoEm": "2026-09-25T18:40:00Z"
}
```

---

### 2.6. Módulo: Carrinho, Checkout e Pagamento (HU-08, HU-09, HU-10)

#### GET /carrinho
Consulta os itens adicionados ao carrinho do comprador autenticado.

*Response (200 OK):*
```json
{
  "itens": [
    { "produtoId": "prd_201", "quantidade": 1, "precoUnitario": 380.00 }
  ],
  "valorTotal": 380.00
}
```

#### POST /carrinho/itens
Adiciona uma peça ao carrinho.

```json
{
  "produtoId": "prd_201",
  "quantidade": 1
}
```
*Response (200 OK):*
```json
{
  "mensagem": "Item adicionado ao carrinho com sucesso."
}
```

#### DELETE /carrinho/itens/{produtoId}
Remove um item do carrinho.

*Response (200 OK):*
```json
{
  "mensagem": "Item removido do carrinho."
}
```

#### PUT /carrinho/itens/{produtoId} (e alias legado `PUT /carrinho`)
Atualiza a quantidade absoluta de um item no carrinho (com trava transacional `FOR UPDATE` em carrinho e estoque).

*Body (schema rigoroso antes do controller):*
```json
{
  "quantidade": 3
}
```

**Regras (validadas via schema Zod antes do controller):**
- Aceita somente objeto `{ quantidade: number }` com valor **inteiro >= 1**.
- Payload inválido (objeto vazio, quantidade < 1, quantidade decimal/float) retorna **400**.
- Se quantidade deixar estoque negativo, retorna **409** (estoque insuficiente).
- A atualização valida estoque existente, pausa, `statusValidacao` e exclusão com atomicidade/rollback.
- Sem estoque disponível: retorna **409**, **não** aceita produto indisponível.

*Response (200 OK):*
```json
{
  "mensagem": "Item atualizado no carrinho."
}
```

#### POST /pedidos/checkout
Efetiva a criação do pedido a partir do carrinho atual.

```json
{
  "enderecoEntrega": {
    "cep": "66000-000",
    "rua": "Rua Principal",
    "numero": "100"
  },
  "opcaoEnvioId": "economico"
}
```
*Response (201 Created):*
```json
{
  "pedidoId": "501",
  "status": "AGUARDANDO_PAGAMENTO",
  "valorFrete": 18.00,
  "valorTotal": 398.00
}
```

> `opcaoEnvioId` é opcional e usa `economico` como padrão. O servidor resolve a
> opção e o valor na tabela interna de frete; valores monetários enviados no
> corpo são ignorados. `valorFrete` é gravado com o pedido na mesma transação
> dos itens/estoque, e `valorTotal` é a soma dos subtotais persistidos mais o
> frete, inclusive em pedidos antigos com frete zero.
> `enderecoEntrega` exige `cep`, `rua` e `numero`; `bairro`, `cidade` e `cpf`
> são opcionais. CPF, quando fornecido, aceita 11 dígitos ou o formato
> `000.000.000-00` e é persistido apenas com dígitos; o banco valida formato,
> não os dígitos verificadores. Comprador autenticado é obrigatório. Carrinho
> vazio retorna `400` e estoque insuficiente retorna `409` com `mensagem`.
> Estoque, pedido, itens, histórico, limpeza do carrinho e evento da fila são
> gravados na mesma transação; erro desfaz o conjunto. O checkout serializa
> acessos ao carrinho, mas não oferece chave de idempotência própria.

#### POST /pagamentos
Processa o pagamento do pedido criado.

```json
{
  "pedidoId": "501",
  "metodoPagamento": "PIX",
  "tokenCartao": null
}
```
*Response (200 OK):*
```json
{
  "transacaoId": "999",
  "status": "APROVADO",
  "statusPedido": "PAGO",
  "dataPagamento": "2026-09-03T21:30:00Z",
  "valorFrete": 18.00,
  "valorTotal": 398.00
}
```

> O débito é feito sobre o total calculado no servidor a partir do
> `valorFrete` persistido e dos subtotais dos itens.
>
> **Idempotência (RN38):** aceita opcionalmente o cabeçalho `Idempotency-Key`
> (também `X-Idempotency-Key`, ou os campos `idempotencyKey` / `eventoId` no corpo). Replays
> sequenciais ou concorrentes com a mesma chave para o mesmo pedido retornam a
> transação original (`idempotente: true`) sem duplicar registros em `pagamento`
> nem `historico_pedido`. Reutilizar a mesma chave em outro pedido retorna `409 Conflict`.
>
> **Recusa, falha ou expiração (RN33):** em caso de recusa (`tokenCartao`
> iniciado por `tok_recusado` / `tok_falha`, `simularFalha: true` ou
> `resultado: "RECUSADO"`) ou expiração (`resultado: "EXPIRADO"` / `tok_expirado`),
> o endpoint responde `402 Payment Required` com `status` (`RECUSADO` ou `EXPIRADO`),
> `statusPedido: "CANCELADO"`, `reservaLiberada: true` e `mensagem`, registrando o
> pagamento recusado/expirado e restaurando atomicamente o estoque reservado dos itens.

---

### 2.7. Módulo: Pedidos e Logística (HU-13, HU-14, HU-18)

#### GET /comprador/pedidos
Lista o histórico de pedidos realizados pelo comprador autenticado.

*Response (200 OK):*
```json
{
  "pedidos": [
    {
      "id": "ped_501",
      "numeroSequencial": 3,
      "status": "PAGO",
      "valorFrete": 18.00,
      "valorTotal": 398.00,
      "criadoEm": "2026-09-03T21:30:00Z",
      "itens": [
        {
          "produtoId": "prd_201",
          "nome": "Vaso de Cerâmica Marajoara",
          "imagemPrincipal": "https://storage.sistemaorigem.com/img1.jpg",
          "quantidade": 1,
          "precoUnitario": 380.00
        }
      ]
    }
  ]
}
```

> Lacuna acordada para a tela de histórico e acompanhamento: cada pedido deve
> trazer os itens comprados (`produtoId`, `nome`, `imagemPrincipal`,
> `quantidade` e `precoUnitario`).
>
> `numeroSequencial` é a posição do pedido no histórico daquele comprador. O
> backend conta os pedidos anteriores do mesmo comprador por data e, em caso de
> empate, por id, incluindo cancelados. Não depende da página atual nem de
> filtros. O `id` continua sendo a chave global usada em links, detalhes e
> verificações de ownership.

#### GET /artesao/pedidos
Lista os pedidos recebidos contendo peças do artesão autenticado.

*Response (200 OK):*
```json
{
  "pedidosRecebidos": [
    { "id": "ped_501", "produtoId": "prd_201", "statusProducao": "EM_PREPARACAO" }
  ]
}
```

> Lacuna acordada para a tela "Gestão de pedidos" do painel do artesão: cada
> pedido precisa de `criadoEm`, `comprador` (`nome` e `local`), `itens`
> (`produtoId`, `nome`, `quantidade` e `precoUnitario`), `valorTotal`,
> `statusProducao` (`NOVO`, `EM_PRODUCAO`, `PRONTO`, `ENVIADO`, `ENTREGUE` ou
> `CANCELADO`), `proximaAcao` e `codigoRastreio` quando já houver envio.

```json
{
  "pedidosRecebidos": [
    {
      "id": "ped_501",
      "criadoEm": "2026-09-11T14:20:00Z",
      "statusProducao": "NOVO",
      "comprador": { "nome": "Marina Costa", "local": "Recife, PE" },
      "itens": [
        {
          "produtoId": "prd_201",
          "nome": "Luminária Mandacaru",
          "quantidade": 1,
          "precoUnitario": 145.00
        }
      ],
      "valorTotal": 145.00,
      "proximaAcao": "ACEITAR",
      "codigoRastreio": null
    }
  ]
}
```

#### PUT /artesao/pedidos/{id}/status
Atualiza o status de produção/envio do pedido.

```json
{
  "statusProducao": "ENVIADO",
  "codigoRastreioCorreios": "AB123456789BR"
}
```

*Response (200 OK):*
```json
{
  "id": "ped_501",
  "statusProducao": "ENVIADO"
}
```

> **Regra de pedido multiloja (única política coerente):** Pedidos com itens de
> lojas diferentes (múltiples artesãos) **não podem ser cancelados/alterados**
> globalmente. Se o pedido contém itens de mais de uma loja, qualquer tentativa
> de mutação de status (`ENVIADO`, `CANCELADO`, `EM_PRODUCAO`, etc.) retorna
> **409** com mensagem sobre separação em subpedidos. Essa regra substitui
> guardas duplicadas e é aplicada no service layer antes de qualquer update no
> banco, garantindo atomicidade/rollback. O rastreio só pode ser informado quando
> o status global permanecer inalterado (pedido de loja única).
```

---

#### GET /notificacoes e GET /pedidos/{id}/notificacoes

Listam notificações `IN_APP` persistidas para o usuário autenticado. A primeira
rota lista as notificações do usuário; a segunda restringe ao pedido informado
e exige que ele seja o comprador ou artesão participante. Também existe o alias
`GET /pedidos/notificacoes`. Pedido inexistente retorna `404`; usuário sem
permissão para o pedido retorna `403`; sem autenticação retorna `401`.

*Resposta (200 OK; valores fictícios):*
```json
{
  "notificacoes": [
    {
      "id": "1",
      "eventoId": "evento-ficticio",
      "pedidoId": "501",
      "destinatarioTipo": "COMPRADOR",
      "canal": "IN_APP",
      "assunto": "Atualização do pedido",
      "mensagem": "Seu pedido foi registrado.",
      "status": "DISPONIVEL",
      "lida": false,
      "enviadaEm": "2026-12-02T12:00:00.000Z"
    }
  ]
}
```

O evento da fila tem estados `PENDENTE`, `PROCESSANDO`, `CONCLUIDO` e
`FALHOU`; esses são estados internos do processamento, não valores de `status`
da notificação retornada. A criação do pedido enfileira o evento na mesma
transação; a disponibilização da notificação depende do worker.

### 2.8. Módulo: Avaliações e Moderação (HU-19, HU-20, HU-21)

#### POST /avaliacoes
Permite ao comprador avaliar uma peça após a compra confirmada.

```json
{
  "pedidoId": "ped_501",
  "produtoId": "prd_201",
  "nota": 5,
  "comentario": "Peça belíssima e acabamento impecável!"
}
```
*Response (201 Created):*
```json
{
  "id": "avl_701",
  "status": "PUBLICADO"
}
```

#### GET /artesao/avaliacoes
Consulta as avaliações recebidas nas peças do artesão.

*Response (200 OK):*
```json
{
  "mediaNotas": 4.9,
  "avaliacoes": [
    { "id": "avl_701", "nota": 5, "comentario": "Peça belíssima e acabamento impecável!" }
  ]
}
```

#### PUT /admin/avaliacoes/{id}/moderar
Modera uma avaliação sinalizada como suspeita ou inapropriada.

```json
{
  "acao": "REMOVER"
}
```
*Response (200 OK):*
```json
{
  "id": "avl_701",
  "status": "REMOVIDO"
}
```

> Lacuna (frontend): `acao` também aceita `"MANTER"`. A avaliação volta a
> `PUBLICADO` e sai da fila de moderação.

#### GET /admin/avaliacoes
Lista as avaliações sinalizadas para moderação (Exclusivo para `ADMINISTRADOR`, persistidas em `avaliacao.status`).
Parâmetro: `status` (`PUBLICADO`, `EM_MODERACAO` ou `REMOVIDO`). Sem ele, devolve todas as sinalizadas, da mais recente para a mais antiga.

Rotas complementares de avaliações:
- `GET /produtos/{id}/avaliacoes`: lista avaliações com status `PUBLICADO` de uma peça e sua média recalculada.
- `GET /comprador/avaliacoes`: lista as avaliações feitas pelo comprador autenticado.

*Response (200 OK):*
```json
{
  "total": 1,
  "itens": [
    {
      "id": "avl_801",
      "produto": { "id": "prd_201", "nome": "Vaso Cerâmica Raízes", "imagemPrincipal": "/produtos/vaso-ceramica.jpg" },
      "autor": "Carlos Mendes",
      "nota": 4,
      "comentario": "Peça bonita. Me chama no zap que faço mais barato.",
      "criadoEm": "2026-10-16T18:10:00Z",
      "motivo": "LINK_OU_CONTATO",
      "sinalizadaEm": "2026-10-16T18:10:05Z",
      "status": "EM_MODERACAO",
      "moderadaEm": null
    }
  ]
}
```
`motivo`: `LINK_OU_CONTATO`, `OFENSA`, `SPAM` ou `DENUNCIA`.

---

### 2.9. Módulo: Suporte (HU-22, HU-23)

#### POST /suporte/tickets
Abre uma solicitação de suporte na plataforma.

```json
{
  "assunto": "Dúvida sobre prazo de entrega",
  "mensagem": "Gostaria de saber se o envio pode ser expresso."
}
```
*Response (201 Created):*
```json
{
  "ticketId": "tkt_801",
  "status": "TRIAGEM_INTELIGENTE"
}
```

#### GET /suporte/tickets
Lista os tickets de suporte abertos pelo usuário autenticado (persistidos nas tabelas `ticket` e `ticket_mensagem`).

*Response (200 OK):*
```json
{
  "tickets": [
    { "ticketId": "801", "assunto": "Dúvida sobre prazo de entrega", "status": "TRIAGEM_INTELIGENTE" }
  ]
}
```

Rotas complementares de suporte e personalização (HU-22, HU-23, HU-24):
- `GET /suporte/tickets/{id}`: consulta detalhe e histórico de mensagens do ticket do usuário autenticado.
- `POST /suporte/tickets/{id}/mensagens`: adiciona nova mensagem (`{ "texto": "..." }`) ao ticket.
- `PUT /suporte/tickets/{id}/status`: atualiza status do ticket (`ABERTO`, `ESCALADO_HUMANO`, `RESOLVIDO`).
- `POST /produtos/{id}/personalizacoes`: registra solicitação de personalização pelo `COMPRADOR` (persistida em `personalizacao`).
- `GET /comprador/personalizacoes`: lista solicitações de personalização do `COMPRADOR` autenticado.

---

### 2.10. Módulo: Recomendações e Painéis de Gestão (HU-15, HU-16, HU-17)

#### GET /produtos/recomendacoes
Retorna recomendações personalizadas de produtos disponíveis para o cliente.

Parâmetros de consulta (todos opcionais):
- `produtoId`: peça de referência que o cliente está vendo.
- `categoria`: nome da categoria desejada.
- `tecnica`: nome da técnica artesanal desejada.
- `regiao`: nome da região desejada.
- `limite`: quantidade máxima de recomendações (padrão `4`, intervalo `1..20`).

Cabeçalho de resposta:
- `X-Recomendacao-Fonte`: `ia` (quando respondido pelo `modulo-ia`) ou `baseline` (quando o módulo não está configurado, está indisponível, excede 2 s ou nenhum critério foi informado).
- A resposta também inclui `produtosRecomendados`, com a mesma lista de `recomendados`.

*Response (200 OK):*
```json
{
  "recomendados": [
    {
      "id": "2013",
      "nome": "Santo Antônio de Barro",
      "preco": 260.00,
      "imagemPrincipal": "/produtos/vaso-ceramica.jpg",
      "artesao": { "id": "1006", "nome": "Ateliê Mãos da Mata" },
      "seloAtivo": true,
      "regiao": { "id": "Zona da Mata - PE", "nome": "Zona da Mata - PE" },
      "modalidadeProducao": "PECA_UNICA",
      "disponibilidade": "DISPONIVEL",
      "motivo": "Recomendado por mesma categoria, mesma técnica artesanal, mesma região.",
      "score": 1.0
    }
  ]
}
```

> Integração com o módulo de IA (HU-17, `modulo-ia/`):
> - O **backend principal** (`GET /produtos/recomendacoes`) consulta o catálogo ativo no PostgreSQL, envia `POST /recommendations` ao `modulo-ia` (autenticado por `X-API-Key`, timeout de `2 s`) levando os critérios solicitados e o catálogo enxuto (`catalog: [{ product_id, name, category, technique, region, available }]`), e hidrata os IDs retornados com os produtos reais do catálogo, anexando `motivo` (`reason`) e `score`.
> - A IA aplica pesos de categoria (`50%`), técnica (`30%`) e região (`20%`) com fallback progressivo de critérios.
> - Somente peças válidas, aprovadas e com `disponibilidade: "DISPONIVEL"` (estoque > 0) entram na resposta; o produto de referência e itens reservados/vendidos/inativos são sempre excluídos.
> - Se o `modulo-ia` estiver fora do ar, responder erro (`4xx`/`5xx`) ou ultrapassar `2 s`, o backend aplica automaticamente o baseline local com os mesmos pesos e devolve `200 OK` com `X-Recomendacao-Fonte: baseline` (itens sem `motivo`).
> - Lista vazia (`recomendados: []`) é resposta válida (RF-11): na página do produto, a seção *"Você também pode gostar"* é ocultada; na página `/recomendacoes`, é exibido estado vazio com link para o catálogo.

#### GET /artesao/painel/metricas
Retorna métricas consolidadas de vendas, estoque e faturamento do artesão.

*Response (200 OK):*
```json
{
  "totalVendasMes": 1520.00,
  "produtosAtivos": 4,
  "pedidosPendentes": 2
}
```

> Lacuna acordada para a tela "Dashboard do artesão": os cartões, o gráfico dos
> últimos 30 dias, os alertas e a lista de pedidos recentes vêm na mesma rota.
> `vendasPorDia` traz um ponto por dia do gráfico e `alertas` traz a contagem de
> itens que precisam de ação, com `destino` indicando a tela que resolve.

```json
{
  "vendasMes": 8420.00,
  "variacaoVendas": 18,
  "pedidosPendentes": 12,
  "pedidosNovos": 3,
  "avaliacaoMedia": 4.8,
  "totalAvaliacoes": 126,
  "visualizacoes": 2846,
  "variacaoVisualizacoes": 24,
  "produtosAtivos": 4,
  "vendasPorDia": [{ "dia": "2026-09-01", "valor": 180.00 }],
  "alertas": [
    {
      "id": "estoque-baixo",
      "quantidade": 3,
      "mensagem": "3 peças com estoque baixo",
      "acao": "Ver estoque",
      "destino": "/painel/artesao/estoque"
    }
  ],
  "pedidosRecentes": [
    {
      "id": "ped_1048",
      "comprador": "Marina Costa",
      "itens": "Luminária Mandacaru × 1",
      "valorTotal": 145.00,
      "statusProducao": "NOVO"
    }
  ]
}
```

#### GET /artesao/envio/configuracoes
Retorna as opções de envio, os tipos de embalagem e os prazos por região usados
pela tela "Transporte e embalagem" do painel do artesão.

*Response (200 OK):*
```json
{
  "opcoes": [
    { "id": "economico", "nome": "Origem Econômico", "prazo": "6 a 8 dias úteis", "ativa": true }
  ],
  "tiposEmbalagem": [{ "id": "caixa-papelao", "nome": "Caixa de papelão reciclado" }],
  "prazosPorRegiao": [{ "regiao": "Nordeste", "prazo": "3 a 5 dias" }]
}
```

#### PUT /artesao/envio/configuracoes
Ativa ou desativa uma opção de envio do artesão.

```json
{
  "opcaoId": "expresso",
  "ativa": true
}
```
*Response (200 OK):*
```json
{
  "id": "expresso",
  "ativa": true
}
```

#### POST /envios/cotacao
Calcula o frete de um pacote com base no CEP de destino, no peso e nas
dimensões informadas pelo ateliê. Rota de cálculo, sem efeito colateral.

```json
{
  "cep": "01310-100",
  "pesoKg": 1.2,
  "dimensoes": { "altura": 30, "largura": 22, "profundidade": 22 }
}
```
*Response (200 OK):*
```json
{
  "servico": { "id": "economico", "nome": "Origem Econômico", "prazo": "6 a 8 dias úteis" },
  "valor": 24.80
}
```

#### GET /admin/painel/metricas
Retorna métricas globais e indicadores administrativos da plataforma.

*Response (200 OK):*
```json
{
  "totalUsuarios": 350,
  "totalArtesaos": 45,
  "volumeTransacionadoGlobal": 28450.00,
  "usuariosCadastrados": [
    { "id": 1, "nome": "Ana Compradora", "papel": "COMPRADOR" },
    { "id": 2, "nome": "Bia Artesã", "papel": "ARTESAO" }
  ],
  "artesaosCadastrados": [
    { "id": 2, "nome": "Bia Artesã", "papel": "ARTESAO" }
  ]
}
```

`usuariosCadastrados` traz a lista completa de contas e `artesaosCadastrados` o recorte
de papel `ARTESAO`, ambos com `id`, `nome` e `papel`. As listas não incluem senha,
hash nem token e existem para consulta no painel; edição e remoção de contas não
fazem parte deste endpoint.

#### GET /admin/monitoramento/rede
Retorna uma leitura atual dos serviços, recursos do host/processo, filas de pedidos e
os até 30 resultados mais recentes de benchmark disponíveis nesta instância do backend.
Restrito ao papel `ADMINISTRADOR`; o prefixo `/api` também é aceito.

*Response (200 OK):*
```json
{
  "coletadoEm": "2026-12-03T16:00:00.000Z",
  "servicos": {
    "api": { "status": "operacional" },
    "postgres": { "status": "operacional", "erro": null },
    "moduloIa": {
      "status": "operacional",
      "latenciaMs": 12.4,
      "httpStatus": 200
    }
  },
  "sistema": {
    "cpuSistemaPercentual": 18.5,
    "intervaloCpuMs": 15000,
    "memoria": {
      "rssBytes": 134217728,
      "heapUsadoBytes": 33554432,
      "heapTotalBytes": 67108864,
      "memoriaSistemaTotalBytes": 8589934592,
      "memoriaSistemaLivreBytes": 4294967296,
      "uptimeSegundos": 7200
    }
  },
  "filas": {
    "eventosPedidoPendentes": 2,
    "eventosPedidoProcessando": 1,
    "eventosPedidoFalhos": 0
  },
  "historico": []
}
```

`cpuSistemaPercentual` é calculado a partir da diferença entre duas leituras do SO;
RSS e heap são do processo Node. Se PostgreSQL/fila não puder ser consultado,
`filas` será `null` e o serviço indicará indisponibilidade. A sonda da IA usa
`GET /readyz` e timeout de 1,5 s; sem `RECOMENDACAO_API_URL`, o estado será
`nao_configurado`. O histórico é em memória, limitado a 30 itens por processo, não
persistido e não compartilhado entre réplicas.

#### POST /admin/monitoramento/rede/benchmarks
Publica no histórico local um resumo de benchmark HTTP. Restrito ao papel
`ADMINISTRADOR`; valida `NetworkBenchmark` no schema OpenAPI. O campo
`perdaPercentual` representa requisições HTTP falhas divididas pelo total de tentativas,
não perda de pacotes IP.

*Request:*
```json
{
  "medidoEm": "2026-12-03T16:00:00.000Z",
  "cenario": "api",
  "destino": "backend /health",
  "totalRequisicoes": 100,
  "requisicoesBemSucedidas": 99,
  "requisicoesFalhas": 1,
  "timeouts": 1,
  "latenciaMs": { "media": 8.2, "minimo": 2.1, "maximo": 51.4, "p95": 17.5, "p99": 51.4 },
  "desvioPadraoMs": 5.1,
  "jitterMs": 4.7,
  "vazao": { "requisicoesPorSegundo": 120, "kilobytesPorSegundo": 84, "bytesTransferidos": 71680 },
  "perdaPercentual": 1
}
```

*Response (201 Created):* o mesmo resumo validado enviado na requisição.

Para as definições e o modo de reproduzir as métricas, consulte
[`metodologia-benchmark.md`](./metodologia-benchmark.md).

---

## 3. Rotas da demonstração de concorrência

Estas rotas existem apenas na API C# da demonstração do produto `prd_201`. Não substituem o checkout geral descrito na seção 2.6. Estoque, pedidos e mensagens são mantidos em memória durante a execução da API.

#### GET /demo/saude

Retorna `200 OK` com `{ "mensagem": "API funcionando" }` quando a API está acessível.

#### GET /demo/estoque

Retorna `{ "estoque": 1 }` antes da primeira compra aprovada e `{ "estoque": 0 }` depois dela.

#### POST /demo/compras

```json
{
  "tentativaId": "8b5ee3de-8305-46ef-8cfa-1c5909c39c9d",
  "usuario": "comprador-1",
  "produtoId": "prd_201",
  "quantidade": 1
}
```

*Response (200 OK), inclusive quando a mesma tentativa é repetida com os mesmos dados:*

```json
{
  "mensagem": "Compra aprovada e notificação enfileirada.",
  "pedidoId": "ped_demo_8b5ee3de830546ef8cfa1c5909c39c9d",
  "usuario": "comprador-1",
  "estoque": 0
}
```

Estoque insuficiente ou ID de tentativa reutilizado com outros dados retorna `409 Conflict` com `{ "mensagem": "..." }`. Entrada inválida retorna `400 Bad Request`. Fila cheia retorna `503 Service Unavailable` sem descontar o estoque.

#### GET /demo/mensagens/{pedidoId}

Consulta o estado da notificação simulada: `ENFILEIRADA`, `PROCESSADA` ou `FALHOU`.

```json
{
  "pedidoId": "ped_demo_8b5ee3de830546ef8cfa1c5909c39c9d",
  "estado": "PROCESSADA"
}
```

Uma mensagem desconhecida retorna `404 Not Found`.

---

### 2.11. Módulo: Perfil do administrador

#### GET /admin/perfil
Devolve a conta de quem administra (Exclusivo para `ADMINISTRADOR`).

*Response (200 OK):*
```json
{
  "nome": "Equipe Origem",
  "email": "admin@origem.dev",
  "funcao": "Curadoria e moderação",
  "telefone": "",
  "criadoEm": "2026-08-01T08:00:00Z"
}
```

#### PUT /admin/perfil
Atualiza nome, função e telefone. O e-mail não muda por aqui.

```json
{
  "nome": "Marina Costa",
  "funcao": "Curadoria",
  "telefone": "(81) 90000-0000"
}
```
*Response (200 OK):*
```json
{
  "nome": "Marina Costa",
  "atualizadoEm": "2026-10-17T10:00:00Z"
}
```
*Erro (400):* `{ "mensagem": "Informe o nome de quem administra." }`

#### PUT /admin/senha
Troca a senha da conta.

```json
{
  "senhaAtual": "********",
  "novaSenha": "********",
  "confirmacao": "********"
}
```
*Response (200 OK):*
```json
{
  "mensagem": "Senha alterada. Use a nova senha no próximo acesso."
}
```
*Erros (400):* senha atual vazia, nova com menos de 8 caracteres, confirmação vazia (`{ "mensagem": "Confirme a nova senha." }`) ou confirmação diferente, cada um com `{ "mensagem": "..." }`.

*Erro (401):* senha atual não confere: `{ "mensagem": "Senha atual incorreta." }`.
