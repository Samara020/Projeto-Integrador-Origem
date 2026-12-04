# Modelagem física do banco de dados — Origem

## 1. Objetivo

Documentar a estrutura física implementada no banco de dados
do marketplace Origem, contemplando tabelas, atributos,
relacionamentos, restrições, índices e procedimentos de instalação.

## 2. Ambiente de referência

- SGBD: PostgreSQL 17.11.
- Banco: origem_db.
- Schema: public.
- ORM: Prisma.
- Container: origem-postgres.
- Porta externa: 5433.
- Porta interna: 5432.
- Data do levantamento: 04/12/2026.

## 3. Inventário físico

| Elemento | Quantidade |
|---|---:|
| Tabelas inicializadas | 21 |
| Colunas | 172 |
| Restrições declaradas | 80 |
| Índices físicos | 55 |
| Índices de chave primária | 21 |
| Índices únicos sem PK | 7 |
| Índices não únicos | 27 |
| Índices parciais | 5 |
| Funções PL/pgSQL | 3 |
| Triggers | 2 |
| Views instaladas | 0 |

Os índices parciais integram o total de índices físicos.

## 4. Tabelas e finalidades

| Tabela | Finalidade |
|---|---|
| usuario | Cadastro e identificação dos usuários |
| categoria | Classificação dos produtos |
| loja | Cadastro dos estabelecimentos dos artesãos |
| produto | Catálogo, disponibilidade e validação de produtos |
| estoque | Controle de quantidades disponíveis |
| imagem | Armazenamento de referências às imagens dos produtos |
| carrinho | Controle do carrinho de compras |
| item_carrinho | Composição do carrinho |
| pedido | Registro dos pedidos |
| item_pedido | Composição e valores dos pedidos |
| pagamento | Registro de pagamentos e idempotência |
| endereco_de_entrega | Informações de entrega |
| historico_pedido | Histórico de estados dos pedidos |
| avaliacao | Avaliações e moderação |
| personalizacao | Solicitações de personalização |
| recuperacao_senha | Controle de recuperação de acesso |
| tentativa_login | Controle de tentativas de autenticação |
| ticket | Registro de solicitações de suporte |
| ticket_mensagem | Mensagens vinculadas ao suporte |
| fila_evento_pedido | Fila persistente de eventos pós-pedido |
| notificacao_pedido | Notificações persistentes de pedidos |

## 5. Estruturas auxiliares de segurança

As tabelas abaixo são criadas sob demanda pelo backend,
por meio de backend/app/src/lib/revogacao-token.ts.

### tokens_revogados

| Coluna | Tipo | Restrição |
|---|---|---|
| token_hash | VARCHAR(64) | PRIMARY KEY |
| expira_em | BIGINT | NOT NULL |

Armazena hashes SHA-256 de tokens revogados e seus respectivos
instantes de expiração em segundos Unix.

### sessoes_invalidadas_usuario

| Coluna | Tipo | Restrição |
|---|---|---|
| usuario_id | VARCHAR(64) | PRIMARY KEY |
| invalidado_ate | BIGINT | NOT NULL |
| versao_sessao | INTEGER | NOT NULL DEFAULT 1 |

Controla a versão monotônica das sessões JWT.
A associação com usuario ocorre na aplicação, sem FK declarada.

Essas duas tabelas não estavam presentes no levantamento inicial
e não integram a contagem das 21 tabelas.

## 6. Integridade e concorrência

O banco utiliza PRIMARY KEY, FOREIGN KEY, UNIQUE, NOT NULL,
CHECK, valores DEFAULT e colunas IDENTITY.

As principais regras incluem:

- Unicidade de e-mail.
- Validação do formato do CPF.
- Preços e quantidades não negativos.
- Quantidades positivas nos itens de compra.
- Consistência do subtotal dos itens do pedido.
- Avaliações entre 1 e 5.
- Controle de estoque de peças únicas.
- Unicidade de eventos e notificações.

### Funções PL/pgSQL

| Função | Finalidade |
|---|---|
| baixar_estoque | Efetuar baixa de estoque com bloqueio FOR UPDATE |
| validar_estoque_peca_unica | Impedir estoque superior a uma unidade para peça única |
| validar_produto_peca_unica | Impedir classificação incompatível com o estoque existente |

## 7. Inicialização e migrações

Os scripts SQL estão localizados em database/sql/.

O backend executa a preparação automática quando
AUTO_SETUP_DB=true.

Caso a tabela usuario não exista, são executados:

1. 01_create_tables.sql
2. 02_integrity_rules.sql
3. 04_create_indexes.sql

Em seguida, são executadas as migrações idempotentes:

1. 07_suporte_exclusao_logica_produto.sql
2. 08_integracao_persistencia.sql
3. 11_regras_integridade_complementares.sql
4. 12_indices_desempenho_consultas.sql
5. 13_fila_eventos_pedido.sql
6. 14_indices_catalogo_e_otimizacao.sql

A carga 05_seed_dados_reais.sql é executada pelo backend
quando não existem usuários cadastrados.

Na inicialização de um volume novo, o container PostgreSQL executa
os seguintes scripts montados pelo compose.yaml:

1. 01_create_tables.sql
2. 02_integrity_rules.sql
3. 04_create_indexes.sql
4. 05_seed_dados_reais.sql
5. 07_suporte_exclusao_logica_produto.sql

Os scripts de inicialização do container não são executados novamente
quando o volume já contém um banco inicializado.

As migrações complementares são executadas pelo backend conforme
a configuração AUTO_SETUP_DB.

## 8. Estruturas versionadas não instaladas inicialmente

O script 09_versao_sessao_usuario.sql registra a estrutura
de versionamento das sessões.

O script 10_estrutura_modulo_ia.sql define:

- idx_produto_recomendacao_ativo;
- vw_catalogo_recomendacao_ia.

Esses scripts não integram a lista automática de migrações
do setup-db.ts. A view não estava instalada no ambiente auditado.

## 9. Instalação com Docker Compose

Na raiz do repositório:

```powershell
Copy-Item .env.example .env
docker compose up -d --build
docker compose ps -a
```

O primeiro comando deve ser executado somente quando o arquivo
.env ainda não existir. Configure as credenciais e demais
variáveis conforme o README principal.

Para consultar as tabelas:

```powershell
docker exec origem-postgres psql -U origem_user -d origem_db -c "\dt"
```

Para consultar os índices:

```powershell
docker exec origem-postgres psql -U origem_user -d origem_db -c "\di"
```

A remoção de volumes Docker não é necessária para uma
inicialização normal e pode provocar perda de dados.

## 10. Documentação complementar

- [Dicionário de dados](dicionario-dados.md)
- [Índices e restrições](indices-e-restricoes.md)
- [Diagrama físico](diagrama-fisico.md)

## 11. Evidências

- [Esquema PostgreSQL](../../docs/evidencias/modelagem-fisica/schema-postgresql.sql)
- [Dicionário CSV](../../docs/evidencias/modelagem-fisica/dicionario-dados.csv)
- [Restrições CSV](../../docs/evidencias/modelagem-fisica/restricoes.csv)
- [Índices CSV](../../docs/evidencias/modelagem-fisica/indices.csv)

As evidências representam a estrutura física observada
na data do levantamento, sem exportação dos registros das tabelas.
