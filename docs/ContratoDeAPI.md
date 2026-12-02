# Contrato da API Origem

## Especificação executável

A referência completa e atual da API **Node.js/Express** é gerada em tempo de
execução a partir das operações documentadas em
[`backend/app/src/openapi.ts`](../backend/app/src/openapi.ts) e dos schemas
compartilhados em [`backend/app/src/schemas/api.schemas.ts`](../backend/app/src/schemas/api.schemas.ts).
Schemas Zod usados pelas rotas são reutilizados na especificação sempre que
existem; validações imperativas são descritas separadamente.

Com o backend em execução:

- Swagger UI: `http://localhost:4000/docs`
- Documento OpenAPI 3.1 em JSON: `http://localhost:4000/openapi.json`

O documento Swagger descreve endpoints, exemplos, parâmetros, corpos, respostas,
erros e requisitos de autenticação. As rotas canônicas estão na raiz e também
podem ser chamadas com o prefixo `/api`. Aliases de compatibilidade são
identificados como obsoletos na especificação.

## Convenções gerais

- Requisições e respostas usam JSON, salvo a interface HTML do Swagger.
- IDs numéricos do banco são serializados como strings.
- Rotas protegidas exigem `Authorization: Bearer <token>`. A documentação
  identifica o papel exigido em cada operação: `COMPRADOR`, `ARTESAO` ou
  `ADMINISTRADOR`.
- Erros padronizados usam `{ "mensagem": "..." }`. Erros Zod podem incluir
  `erros`, com o caminho e a mensagem de validação.
- Códigos usuais: `200`, `201`, `400`, `401`, `402`, `403`, `404`, `409`,
  `413`, `429`, `500` e, em verificações de saúde, `503`. A especificação
  registra apenas códigos aplicáveis a cada operação.

## Áreas documentadas

O Swagger inclui as operações de autenticação, catálogo, produtos, perfis,
personalizações, carrinho, pedidos, notificações, pagamentos, avaliações,
suporte, painéis administrativos e do artesão, frete, saúde/diagnóstico e
demonstração de concorrência em Express. A especificação também lista os aliases
legados ainda registrados no Express.

### Demonstração C#

A API C# em `backend/backend/Origem.Concorrencia` é um serviço independente,
com estado em memória e porta/configuração próprias. Ela **não** está incluída
na especificação da API Node. Seus endpoints e limites estão documentados em
[`backend/README.md`](../backend/README.md).

## Divergências funcionais conhecidas

Estas divergências são descritas para que a documentação não prometa um
comportamento que o backend ainda não implementa. Nenhuma delas foi alterada
durante a inclusão do Swagger.

| Operação | Comportamento atual | Correção proposta, fora do escopo desta mudança |
|---|---|---|
| `GET /produtos?avaliacaoMin=...` | O parâmetro chega à API, mas o serviço não o encaminha ao repositório; portanto, não filtra resultados. | Encaminhar o filtro e cobrir a busca com teste de integração antes de remover a ressalva da documentação. |
| `POST /carrinho/itens` sem `quantidade` | O schema Zod define default `1`, mas a rota descarta o objeto parseado. Na prática, a quantidade precisa ser enviada e a omissão pode falhar. | Atribuir o resultado do parse a `req.body` ou remover o default, conforme o comportamento desejado, e testar o caso omitido. |
| `POST /demo/compras` com erro | O handler async lança erros sem encaminhá-los ao middleware; no Express 4, as falhas de validação e regra de negócio não têm resposta HTTP confiável. | Encaminhar a rejeição com `try/catch` e `next(error)` ou `.catch(next)`, e testar respostas 400/409. |
| Recomendações | `GET /produtos/recomendacoes` é atendido primeiro pelo controller público; o handler do painel registrado no mesmo caminho é sombreado. `GET /painel/produtos/recomendacoes` é a operação protegida distinta. | Remover ou realocar o handler sombreado somente após decidir compatibilidade de rota e consumidores. |

O cadastro também retorna token e dados de usuário junto aos dados cadastrais;
essa resposta está representada no OpenAPI. O perfil administrativo não inclui
`criadoEm` na resposta atual. Respostas específicas como o `402` de pagamento,
o `429` de login com `Retry-After` e o `503` de saúde do banco estão
documentadas por operação.
