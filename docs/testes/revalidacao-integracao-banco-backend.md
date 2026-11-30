# Revalidação da Integração do Banco de Dados com o Backend

## 1. Identificação

- Projeto: Origem — Marketplace de Artesanato Pernambucano
- Data: 30/11/2026
- Branch: refactor/validacao-integracao-banco-backend
- Cartão: Validar a integração do banco com o backend
- SGBD: PostgreSQL 17
- ORM: Prisma 5.22.0
- Ambiente de testes: Jest
- Status técnico: Revalidação aprovada

## 2. Objetivo

Revalidar a integração entre o banco de dados PostgreSQL e o backend do projeto Origem, considerando as incompatibilidades anteriormente identificadas no schema e a perda de campos da entidade Produto.

A revalidação contempla a configuração da conexão, a compatibilidade estrutural, as operações de consulta e gravação, o tratamento de erros de persistência, as regras de integridade e a execução dos testes de regressão.

## 3. Configuração do ambiente

A conexão com o PostgreSQL foi validada mediante a verificação dos containers Docker, a autenticação no banco de dados e a consulta ao endpoint de saúde do backend.

Foram utilizados bancos isolados para preservar os dados do ambiente principal:

| Banco | Finalidade |
|---|---|
| origem_db | Banco principal do projeto |
| origem_revalidacao_base | Banco de referência |
| origem_revalidacao | Banco exclusivo de testes |

As variáveis DATABASE_URL e DIRECT_URL foram direcionadas ao banco de referência, enquanto DATABASE_URL_TEST foi direcionada ao banco exclusivo de testes.

A proteção existente em tests/env.ts foi preservada.

## 4. Compatibilidade estrutural

A comparação entre o schema Prisma e a estrutura física do PostgreSQL identificou inicialmente nove divergências nas estruturas modeladas.

### 4.1. Divergências corrigidas

| Divergência | Quantidade | Correção |
|---|---:|---|
| Precisão de campos temporais | 7 | Declaração explícita de Timestamp(6) no Prisma |
| Nome de chave estrangeira de Produto | 1 | Adequação ao nome existente no PostgreSQL |
| Índice de idempotência de pagamento | 1 | Substituição do índice único parcial por índice único convencional |
| Total | 9 | Corrigidas |

As alterações foram realizadas nos seguintes arquivos:

- backend/app/prisma/schema.prisma
- database/sql/08_integracao_persistencia.sql

O script SQL atualizado foi executado duas vezes no banco isolado, comprovando sua reaplicação sem erros.

Após as correções, o Prisma Diff retornou No difference detected e código de saída 0, antes da criação das tabelas auxiliares de segurança pelo backend.

### 4.2. Tabelas auxiliares

As tabelas tokens_revogados e sessoes_invalidadas_usuario são criadas e gerenciadas diretamente pelo arquivo backend/app/src/lib/revogacao-token.ts.

Essas estruturas não possuem representação no schema Prisma.

Sua presença após a execução dos testes constitui uma diferença arquitetural conhecida, não uma perda de campos das entidades modeladas.

As tabelas foram preservadas e seus comportamentos de segurança foram validados pelos testes de regressão.

## 5. Validação das operações de consulta e gravação

Foram executados testes de integração envolvendo produtos, pedidos, pagamentos, perfis de usuários, personalizações, tickets, mensagens e recuperação de senha.

### 5.1. Campos de Produto

Os seguintes campos foram validados quanto à criação, consulta, atualização e preservação após atualização parcial:

| Campo | Resultado |
|---|---|
| sku | Aprovado |
| material | Aprovado |
| dimensoes | Aprovado |
| peso | Aprovado |
| certificado | Aprovado |
| informacoesOrigem | Aprovado |
| prazoProducaoDias | Aprovado |
| capacidadeProducao | Aprovado |

Os testes complementares consultam diretamente o PostgreSQL após as operações realizadas pela API, comprovando a persistência dos valores.

## 6. Tratamento de erros de persistência

Foram implementados testes específicos para o middleware de tratamento de erros.

| Código | Resposta esperada | Resultado |
|---|---|---|
| P2002 | HTTP 409 | Aprovado |
| P2003 | HTTP 400 | Aprovado |
| P2025 | HTTP 404 | Aprovado |
| Erro inesperado | HTTP 500 | Aprovado |

Os testes do middleware utilizam erros simulados para verificar o contrato HTTP.

Os testes de integração com o PostgreSQL também confirmam a ocorrência real dos códigos P2002, P2003 e P2025.

## 7. Validação das regras de integridade

Foram identificadas 58 restrições e dois gatilhos distintos no banco de dados utilizado durante a revalidação.

Foram implementados e aprovados os seguintes cenários complementares:

| Cenário | Resultado |
|---|---|
| Rejeição de e-mail duplicado | Aprovado |
| Rejeição de referência inexistente | Aprovado |
| Rejeição de campo obrigatório nulo | Aprovado |
| Rejeição de preço negativo | Aprovado |
| Rejeição de estoque negativo | Aprovado |
| Rejeição de CPF com formato inválido | Aprovado |
| Rejeição de subtotal inconsistente | Aprovado |
| Rejeição de quantidade igual a zero | Aprovado |
| Controle de estoque de peça única | Aprovado |
| Rejeição de conversão inválida para peça única | Aprovado |
| Rejeição de chave de idempotência duplicada | Aprovado |
| Aceitação de múltiplas chaves de idempotência nulas | Aprovado |
| Atualização de registro inexistente | Aprovado |

## 8. Testes complementares implementados

| Arquivo | Testes aprovados |
|---|---:|
| revalidacao-produto.test.ts | 2 |
| error-middleware.unit.test.ts | 4 |
| revalidacao-integridade.test.ts | 13 |
| Total | 19 |

Os testes existentes foram preservados.

## 9. Regressão completa do backend

A regressão completa foi executada em 30/11/2026 mediante o comando:

npm test -- --verbose

| Indicador | Resultado |
|---|---:|
| Suítes executadas | 20 |
| Suítes aprovadas | 20 |
| Testes executados | 219 |
| Testes aprovados | 219 |
| Testes reprovados | 0 |
| Testes ignorados | 0 |
| Taxa de aprovação | 100% |
| Tempo de execução | 43,019 segundos |
| Código de saída | 0 |

Os 19 testes complementares estão incluídos nos 219 testes da regressão completa.

Também foram executados com sucesso:

- npx prisma validate
- npx prisma generate
- npm run build

## 10. Evidências

As evidências estão armazenadas no diretório docs/testes/evidencias.

| Evidência | Finalidade |
|---|---|
| [Conexão PostgreSQL](evidencias/revalidacao-conexao-postgresql.txt) | Configuração e disponibilidade |
| [Schema PostgreSQL](evidencias/revalidacao-schema-postgresql.txt) | Estrutura física inicial |
| [Prisma antes](evidencias/revalidacao-schema-prisma-antes.txt) | Divergências estruturais |
| [Prisma depois](evidencias/revalidacao-schema-prisma-depois.txt) | Compatibilidade estrutural após correções |
| [Integração e persistência](evidencias/revalidacao-integracao-persistencia.txt) | Operações persistentes |
| [Produtos](evidencias/revalidacao-produtos.txt) | Consulta, gravação e propriedade |
| [Pedidos e pagamentos](evidencias/revalidacao-pedidos-pagamentos.txt) | Transações e idempotência |
| [Segurança e contratos](evidencias/revalidacao-seguranca-contratos.txt) | Segurança e contratos da API |
| [Tabelas auxiliares](evidencias/revalidacao-tabelas-auxiliares.txt) | Estruturas de segurança |
| [Restrições de integridade](evidencias/revalidacao-restricoes-integridade.txt) | Restrições do PostgreSQL |
| [Gatilhos](evidencias/revalidacao-triggers-integridade.txt) | Regras implementadas por triggers |
| [Testes complementares](evidencias/revalidacao-testes-complementares.txt) | Novos cenários automatizados |
| [Regressão completa](evidencias/revalidacao-regressao-completa-backend.txt) | Resultado consolidado |

Os três arquivos com o sufixo bloqueio-inicial preservam o histórico das primeiras tentativas de execução, interrompidas pela proteção contra utilização do mesmo banco para execução normal e testes.

O bloqueio foi resolvido mediante a separação dos bancos, sem desativar os mecanismos de segurança existentes.

## 11. Limitações conhecidas

- A revalidação foi realizada em ambiente local e isolado, não constituindo validação em produção.
- As tabelas auxiliares de segurança são gerenciadas diretamente por SQL e não fazem parte do schema Prisma.
- O Prisma Diff não substitui a validação das restrições CHECK e dos gatilhos do PostgreSQL.
- Os testes do middleware verificam o contrato HTTP mediante simulação de erros, complementados por testes reais de integridade.
- A aprovação dos testes não representa cobertura integral de todas as combinações possíveis de dados e regras de negócio.
- A revalidação está restrita ao backend e à sua integração com o banco de dados.
- Os testes unitários de recomendação não comprovam, isoladamente, a disponibilidade de um serviço externo de IA.
- Não foram realizadas avaliações específicas de desempenho, escalabilidade ou carga.
- A aplicação das alterações no ambiente principal depende da integração da branch e do procedimento de implantação do projeto.

## 12. Rastreabilidade do cartão

| Item do checklist | Seção | Resultado |
|---|---|---|
| Conferir a configuração de conexão com o PostgreSQL | 3 | Atendido |
| Verificar a compatibilidade entre os campos do banco e as entidades utilizadas pelo backend | 4 | Atendido |
| Testar as operações de consulta e gravação implementadas | 5 | Atendido |
| Validar o tratamento de erros de persistência | 6 | Atendido |
| Conferir se as regras de integridade são respeitadas pela aplicação | 7 | Atendido |
| Registrar evidências dos testes de integração | 10 | Atendido |
| Documentar eventuais limitações ou funcionalidades ainda não integradas | 11 | Atendido |

## 13. Conclusão

A revalidação da integração entre o PostgreSQL e o backend do projeto Origem foi concluída com aprovação técnica.

As nove divergências estruturais identificadas foram corrigidas, os oito campos de Produto foram revalidados e os cenários complementares de persistência e integridade foram aprovados.

A regressão completa apresentou 219 testes aprovados em 20 suítes, sem reprovações ou testes ignorados.

Os sete itens do checklist foram atendidos tecnicamente, ficando a disponibilização das alterações condicionada ao registro e envio dos arquivos na branch de refatoração.
