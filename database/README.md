# Banco de Dados — Origem

## 1. Visão geral

Este diretório contém os scripts SQL e a documentação do banco de dados do projeto **Origem**, um marketplace voltado ao artesanato pernambucano.

A estrutura utiliza PostgreSQL e contempla tabelas, relacionamentos, chaves primárias e estrangeiras, restrições de integridade, índices, funções e gatilhos destinados a preservar a consistência dos dados e apoiar as regras de negócio.

Este documento apresenta os requisitos do ambiente, a organização dos arquivos, os comandos de execução, os procedimentos de verificação e os resultados dos testes registrados.

Os registros históricos utilizam `origem_teste`. Na revalidação de 02/12/2026, a carga sintética utilizou `origem_dados_teste` e os testes automatizados utilizaram `origem_card19_test`. O banco principal `origem_db` permaneceu separado.

## 2. Requisitos

Para executar os scripts, são necessários:

- Docker Desktop;
- Docker Compose;
- PostgreSQL 17;
- PowerShell;
- arquivos SQL disponíveis no repositório.

O pgAdmin 4 é opcional e pode ser utilizado para consultar tabelas, executar comandos SQL e inspecionar relacionamentos visualmente.

## 3. Organização dos arquivos SQL

Os scripts estão localizados em `database/sql/`.

| Arquivo | Finalidade |
|---|---|
| `01_create_tables.sql` | Cria as 14 tabelas e suas restrições estruturais. |
| `02_integrity_rules.sql` | Define funções e gatilhos de integridade. |
| `04_create_indexes.sql` | Cria 12 índices adicionais. |
| `03_seed_teste.sql` | Insere 29 registros sintéticos e ajusta as sequências das entidades preenchidas. |
| `05_seed_dados_reais.sql` | Carga de catálogo da aplicação; não integra a carga sintética. |
| `07_suporte_exclusao_logica_produto.sql` | Acrescenta suporte à exclusão lógica de produtos. |
| `08_integracao_persistencia.sql` | Complementa a estrutura de persistência. |
| `09_versao_sessao_usuario.sql` | Estrutura de versionamento de sessão; fora da sequência sintética validada. |
| `11_regras_integridade_complementares.sql` | Acrescenta restrições complementares. |
| `10_estrutura_modulo_ia.sql` | Cria o índice parcial de recomendação e a view `vw_catalogo_recomendacao_ia` para o módulo de IA. |
| `sql_backup/create_tables_backup.sql` | Cópia de segurança da versão inicial do esquema. Não faz parte da sequência normal de execução. |

**Importante:** antes de executar qualquer script, confira seu conteúdo e o banco selecionado. Scripts de criação podem falhar quando executados sobre objetos existentes ou causar inconsistências quando alterados para contornar erros.

## 4. Configuração do ambiente Docker

O ambiente utiliza um contêiner PostgreSQL com a porta `5432` do contêiner mapeada para a porta `5433` do computador.

| Configuração | Valor |
|---|---|
| Contêiner | `origem-postgres` |
| Porta no computador | `5433` |
| Porta no contêiner | `5432` |
| Banco de carga sintética | `origem_dados_teste` |
| Banco de regressão utilizado | `origem_card19_test` |
| Banco sintético alternativo autorizado | `origem_teste` |
| Banco principal | `origem_db` |
| Usuário PostgreSQL | `origem_user` |

As credenciais devem ser configuradas localmente. O arquivo `.env` não deve conter informações sensíveis versionadas no Git.

### 4.1. Verificar se o contêiner está em execução

Execute no PowerShell:

```powershell
docker ps --filter "name=origem-postgres"
```

O contêiner `origem-postgres` deve aparecer na listagem.

### 4.2. Verificar a disponibilidade do PostgreSQL

```powershell
docker exec origem-postgres pg_isready -U origem_user
```

A resposta esperada indica que o servidor está aceitando conexões.

### 4.3. Confirmar o acesso ao banco de testes

```powershell
docker exec origem-postgres psql -U origem_user -d origem_dados_teste -c "SELECT current_database(), current_user, version();"
```

Confirme que o banco retornado é `origem_dados_teste` antes de executar os testes.

## 5. Preparação do banco de testes

Execute na raiz do repositório, com o serviço PostgreSQL disponível. Crie o banco somente se ainda não existir:

```powershell
docker compose exec -T postgres psql -U origem_user -d postgres -c "SELECT datname FROM pg_database WHERE datname = 'origem_dados_teste';"
```

```powershell
docker compose exec -T postgres psql -U origem_user -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE origem_dados_teste;"
```

Confirme o destino e verifique se não existem tabelas antes de preparar o esquema:

```powershell
docker compose exec -T postgres psql -U origem_user -d origem_dados_teste -c "SELECT current_database();"
docker compose exec -T postgres psql -U origem_user -d origem_dados_teste -c "\dt"
```

Se o banco já estiver preparado ou preenchido, não repita a criação nem a carga. Não remova bancos, tabelas ou volumes automaticamente. O banco principal e o banco de regressão devem permanecer separados da carga sintética.

## 6. Ordem de execução

A sequência validada em 02/12/2026 foi:

1. `01_create_tables.sql`
2. `02_integrity_rules.sql`
3. `04_create_indexes.sql`
4. `07_suporte_exclusao_logica_produto.sql`
5. `08_integracao_persistencia.sql`
6. `11_regras_integridade_complementares.sql`
7. `03_seed_teste.sql`

Os seis primeiros scripts preparam a estrutura; o último insere os dados sintéticos. Os scripts 05, 09 e 10 não foram aplicados nessa preparação específica. A carga sintética não é executada automaticamente pelo Docker Compose.

Com `AUTO_SETUP_DB=true`, o backend aplica os scripts idempotentes `07_suporte_exclusao_logica_produto.sql`, `08_integracao_persistencia.sql`, `11_regras_integridade_complementares.sql`, `12_indices_desempenho_consultas.sql` e `13_fila_eventos_pedido.sql` nessa ordem. Em uma instalação com `AUTO_SETUP_DB=false`, aplique esses scripts na mesma ordem após preparar a estrutura básica. Os índices do script `12` dependem da coluna `produto.status_validacao`, criada pelo script `08`. Consulte as instruções de [índices de consultas](../docs/desempenho-consultas.md) e da [fila de pedidos](../docs/arquitetura/fila-assincrona-pedidos.md).

## 7. Como executar os scripts SQL

### 7.1. Preparar a estrutura

```powershell
chcp 65001
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$scripts = @(
    '01_create_tables.sql',
    '02_integrity_rules.sql',
    '04_create_indexes.sql',
    '07_suporte_exclusao_logica_produto.sql',
    '08_integracao_persistencia.sql',
    '11_regras_integridade_complementares.sql'
)
foreach ($script in $scripts) {
    Get-Content "database/sql/$script" -Raw -Encoding UTF8 |
        docker compose exec -T postgres psql -U origem_user -d origem_dados_teste -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw "Falha em $script" }
}
```

### 7.2. Inserir os dados sintéticos

Confirme que todas as tabelas estão vazias antes da carga.

```powershell
$tabelas = docker compose exec -T postgres psql -U origem_user -d origem_dados_teste -At -c "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
if ($LASTEXITCODE -ne 0 -or -not $tabelas) { throw "Falha ao listar tabelas" }
foreach ($tabela in $tabelas) {
    $total = docker compose exec -T postgres psql -U origem_user -d origem_dados_teste -At -c "SELECT COUNT(*) FROM $tabela;"
    if ($LASTEXITCODE -ne 0 -or $total -ne '0') { throw "Tabela nao vazia ou erro: $tabela" }
}
Get-Content database/sql/03_seed_teste.sql -Raw -Encoding UTF8 |
    docker compose exec -T postgres psql -U origem_user -d origem_dados_teste -v ON_ERROR_STOP=1
if ($LASTEXITCODE -ne 0) { throw 'Falha na carga sintetica' }
```

### 7.3. Cuidados

O seed utiliza identificadores fixos, não é idempotente e admite somente `origem_teste` e `origem_dados_teste`. A carga é transacional. `ON_ERROR_STOP=1` interrompe o processamento em caso de erro, mas não torna todos os scripts estruturais uma única transação. Não execute o backup na sequência normal. Não utilize `origem_db` para testes.

A estrutura do módulo de IA é tratada separadamente na seção 17.

## 8. Verificação da estrutura

Após a execução dos scripts, utilize as consultas a seguir para conferir o esquema.

### 8.1. Contar as tabelas

```powershell
docker exec origem-postgres psql -U origem_user -d origem_dados_teste -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';"
```

**Resultado confirmado em 02/12/2026:** `19` tabelas. O esquema inicial de `01_create_tables.sql` contém 14 tabelas.

### 8.2. Listar as tabelas

```powershell
docker exec origem-postgres psql -U origem_user -d origem_dados_teste -c "\dt"
```

Confira os nomes das tabelas exibidas e compare-os com os definidos nos seis scripts estruturais.

### 8.3. Contar as chaves estrangeiras

```powershell
docker exec origem-postgres psql -U origem_user -d origem_dados_teste -c "SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema = 'public' AND constraint_type = 'FOREIGN KEY';"
```

Resultado confirmado em 02/12/2026: 22 chaves estrangeiras. O registro histórico do esquema inicial indicava 16.

### 8.4. Consultar as restrições CHECK

```powershell
docker exec origem-postgres psql -U origem_user -d origem_dados_teste -c "SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema = 'public' AND constraint_type = 'CHECK';"
```

Essa consulta permite verificar as restrições `CHECK` registradas no esquema. O registro anterior indicou 11 restrições, valor que deve ser reconfirmado após alterações nos scripts.

### 8.5. Listar os índices

```powershell
docker exec origem-postgres psql -U origem_user -d origem_dados_teste -c "SELECT indexname, tablename FROM pg_indexes WHERE schemaname = 'public' ORDER BY tablename, indexname;"
```

A consulta apresenta os índices existentes. Para conferir os 12 índices adicionais, compare os nomes retornados com `04_create_indexes.sql`, sem confundir esses índices com os criados automaticamente para chaves primárias e restrições de unicidade.

### 8.6. Listar as funções relacionadas ao estoque

```powershell
docker exec origem-postgres psql -U origem_user -d origem_dados_teste -c "SELECT routine_name FROM information_schema.routines WHERE routine_schema = 'public' AND routine_type = 'FUNCTION' ORDER BY routine_name;"
```

Confira se a função `baixar_estoque` aparece na listagem.

## 9. Controle de estoque

O banco possui a função `baixar_estoque(p_id_produto, p_quantidade)`, destinada a controlar a baixa de estoque.

Conforme os testes registrados, a função:

- rejeita quantidades menores ou iguais a zero;
- utiliza `FOR UPDATE` para bloquear a linha de estoque durante a operação;
- rejeita produtos sem registro de estoque;
- rejeita baixas superiores à quantidade disponível;
- atualiza a quantidade disponível após validar a operação.

O bloqueio da linha ajuda a evitar inconsistências quando operações concorrentes tentam modificar o mesmo estoque.

O registro do pedido e a baixa de estoque devem ser tratados de forma consistente na transação de checkout.

Na regressão de 02/12/2026, os testes de confirmações simultâneas do carrinho e pagamentos concorrentes foram aprovados. Isso não comprova, isoladamente, que o checkout utiliza diretamente a função SQL `baixar_estoque`.

## 10. Regras para peças únicas

Os gatilhos relacionados às peças únicas impedem estoque superior a uma unidade para produtos classificados dessa forma.

As regras também tratam a situação em que um produto comum é alterado para peça única enquanto possui mais de uma unidade em estoque.

Essas validações ajudam a preservar as regras de negócio no banco de dados, complementando as verificações realizadas pela aplicação.

## 11. Testes de integridade

Os testes históricos de integridade foram executados no banco `origem_teste`.

| Teste | Resultado registrado |
|---|---|
| Criação das 14 tabelas | Executada |
| Criação das funções e dos gatilhos | Executada |
| Criação dos 12 índices adicionais | Executada |
| Rejeição de CPF não numérico | Testada |
| Rejeição de preço negativo | Testada |
| Rejeição de quantidade negativa no estoque | Testada |
| Rejeição de baixa acima do estoque disponível | Testada |
| Baixa válida de uma unidade | Testada |
| Rejeição de estoque superior a uma unidade para peça única | Testada |
| Rejeição da alteração para peça única com estoque superior a uma unidade | Testada |
| Verificação da remoção dos registros temporários dos testes de integridade | Registrada |

Esses resultados correspondem aos testes anteriormente registrados e não significam que todos foram repetidos após a última alteração do banco.

### 11.1. Como reproduzir os testes

Para reproduzir uma validação:

1. Utilize um banco de testes preparado e confirme o nome do banco conectado.
2. Identifique no arquivo SQL a tabela, a coluna e a restrição responsáveis pela regra que será testada.
3. Execute uma operação válida para verificar o comportamento esperado.
4. Execute uma operação inválida, com os dados adequados para acionar a restrição.
5. Confira se o PostgreSQL rejeitou a operação conforme esperado.
6. Verifique se os dados permaneceram consistentes após a tentativa.
7. Registre o comando executado, o resultado obtido e qualquer ajuste necessário.

Para testar operações que alteram dados, utilize uma transação quando apropriado e confirme que as alterações temporárias foram revertidas. A transação não substitui a verificação dos efeitos de funções e gatilhos.

Os testes devem utilizar os nomes reais de tabelas e colunas definidos nos scripts. Não execute comandos genéricos de alteração de dados sem antes conferir o esquema.

## 12. Validação com dados sintéticos

### 12.1. Dados utilizados

A carga histórica continha 15 registros. A carga atual, validada em 02/12/2026 no banco `origem_dados_teste`, contém 29 registros em 14 das 19 tabelas.

| Entidade | Quantidade |
|---|---:|
| Usuário | 3 |
| Categoria | 2 |
| Loja | 1 |
| Produto | 5 |
| Estoque | 5 |
| Imagem | 5 |
| Endereço de entrega | 1 |
| Carrinho | 1 |
| Item de carrinho | 1 |
| Pedido | 1 |
| Item de pedido | 1 |
| Pagamento | 1 |
| Histórico de pedido | 1 |
| Avaliação | 1 |
| **Total** | **29** |

Personalização, recuperação de senha, tentativa de login, ticket e mensagens de ticket permanecem vazias. Os hashes de senha não tiveram autenticação validada; as imagens são ilustrativas.

### 12.2. Cenários

| Produto | Validação | Estoque |
|---|---|---:|
| 9001 — Peça de Teste | APROVADA | 5 |
| 9002 — Produto sem Estoque | APROVADA | 0 |
| 9003 — Peça Única de Teste | APROVADA | 1 |
| 9004 — Produto Pendente | PENDENTE | 3 |
| 9005 — Produto Reprovado | REPROVADA | 3 |

### 12.3. Consultas de verificação

```powershell
docker compose exec -T postgres psql -U origem_user -d origem_dados_teste -c "SELECT p.id_produto, p.nome, p.status_validacao, e.quantidade_disponivel FROM produto p JOIN estoque e ON e.fk_produto_id_produto = p.id_produto ORDER BY p.id_produto;"
docker compose exec -T postgres psql -U origem_user -d origem_dados_teste -c "SELECT p.id_pedidos, p.status, i.quantidade, i.subtotal, pg.valor FROM pedido p JOIN item_pedido i ON i.fk_pedido_id_pedidos = p.id_pedidos JOIN pagamento pg ON pg.fk_pedido_id_pedidos = p.id_pedidos;"
```

Cinco consultas relacionais foram aprovadas: catálogo, pedido, carrinho, avaliação e histórico. O pedido possui duas unidades de R$ 25,00, subtotal e pagamento pendente de R$ 50,00, com frete zero. As 12 sequências das tabelas preenchidas apresentaram próximo ID superior ao maior ID existente.

### 12.4. Cenários negativos e regressão

Sete operações inválidas foram rejeitadas: tipo de usuário, categoria inexistente, preço negativo, estoque negativo, estoque superior a uma unidade para peça única, subtotal inconsistente e modalidade de produção inválida. Os estados pendente e reprovado são dados válidos, não violações de integridade.

Os testes automatizados foram executados em `origem_card19_test`, nunca no banco da carga sintética. Configure `DATABASE_URL_TEST` para um banco exclusivo de regressão, com esquema preparado, distinto do banco principal e do banco sintético. As rotinas de limpeza podem excluir registros do banco de regressão.

```powershell
npm --prefix backend/app test -- --runTestsByPath tests/relacionamentos-integridade.test.ts tests/revalidacao-integridade.test.ts tests/integracao-persistencia.test.ts tests/recomendacoes-persistencia.test.ts --verbose
npm --prefix backend/app test
npm run test:politica
```

Resultados locais: 53 testes específicos (incluídos nos 277 totais), 22 suítes e 277 testes aprovados, última execução em 43,974 segundos, rastreabilidade 69/69 e zero violações da política. O estado das issues não foi conferido localmente; 23 de 24 casos do backlog estão marcados como automatizados.

Relatório: [Preparação e validação dos dados de teste](../docs/testes/dados-de-teste-banco.md).

Evidências: [Banco](../docs/testes/evidencias/dados-de-teste-banco.txt), [Backend](../docs/testes/evidencias/dados-de-teste-backend.txt) e [Política](../docs/testes/evidencias/dados-de-teste-politica.txt).

## 13. Segurança e boas práticas

- Não versionar arquivos `.env` que contenham credenciais reais.
- Manter um arquivo `.env.example` sem senhas reais para documentar as variáveis necessárias.
- Utilizar o banco de testes para validar scripts e alterações estruturais.
- Não executar scripts destrutivos sem revisar seu conteúdo e confirmar o banco selecionado.
- Manter os arquivos SQL versionados para rastrear alterações no esquema e nas regras de integridade.
- Conferir os resultados das consultas de verificação após alterações.
- Não considerar um teste aprovado apenas porque o comando foi executado; verificar o resultado esperado.
- Não afirmar compatibilidade com ferramentas de ORM sem validar o esquema efetivamente utilizado pela aplicação.

## 14. Pendências e limites da validação

- Reproduzir os testes de integridade após mudanças relevantes nos scripts.
- Registrar falhas, correções e novas execuções.
- Confirmar a execução desta alteração no GitHub Actions.
- Validar especificamente a autenticação dos usuários sintéticos e os fluxos que dependam das cinco tabelas complementares, se exigidos pelo escopo.
- Verificar a utilização direta da função SQL de estoque pelo checkout, caso seja requisito arquitetural.

A regressão local comprova os comportamentos exercitados pelas suítes, mas não substitui uma auditoria completa de compatibilidade entre todo o esquema SQL e o Prisma.

## 15. Critérios para considerar a validação concluída

A validação do banco de dados pode ser considerada concluída para uma versão específica quando:

- os scripts de criação forem executados sem erros em um banco de testes preparado;
- as tabelas, restrições e índices corresponderem ao esquema esperado;
- as regras de integridade forem verificadas com operações válidas e inválidas;
- os relacionamentos dos dados sintéticos forem confirmados por consultas;
- os resultados forem registrados;
- as pendências de integração forem identificadas separadamente das funcionalidades já testadas.

A validação do esquema SQL, isoladamente, não comprova a integração completa com o backend ou com o checkout.

## 16. Resumo

Este documento descreve a organização dos scripts SQL, a configuração do ambiente Docker, a sequência de execução, os comandos PowerShell, as consultas de verificação, as regras de integridade e os resultados registrados dos testes com dados sintéticos.

Utilize `origem_dados_teste` para a carga sintética e um banco exclusivo separado para regressão automatizada. O banco principal `origem_db` deve permanecer isolado dos testes.

## 17. Estrutura do módulo de IA (`10_estrutura_modulo_ia.sql`)

O script aplica o índice `idx_produto_recomendacao_ativo` e a view `public.vw_catalogo_recomendacao_ia` de forma idempotente, conforme a documentação anterior. Não integra a sequência de carga sintética validada em 02/12/2026.

A aplicação no banco de catálogo deve ser planejada separadamente, após conferir o destino e os pré-requisitos. Não execute alterações no banco principal como parte dos testes.
## Documentação da modelagem física

A estrutura física do PostgreSQL foi auditada em 04/12/2026, contemplando 21 tabelas inicializadas, 172 colunas, 80 restrições, 25 chaves estrangeiras e 55 índices físicos.

### Documentação técnica

- [Modelagem física do banco de dados](docs/modelagem-fisica.md)
- [Dicionário de dados](docs/dicionario-dados.md)
- [Índices e restrições](docs/indices-e-restricoes.md)
- [Diagrama físico atualizado](docs/diagrama-fisico.md)
- [Código-fonte do diagrama Mermaid](docs/diagrama-fisico.mmd)

### Evidências do levantamento

- [Esquema físico PostgreSQL](../docs/evidencias/modelagem-fisica/schema-postgresql.sql)
- [Dicionário de dados CSV](../docs/evidencias/modelagem-fisica/dicionario-dados.csv)
- [Restrições CSV](../docs/evidencias/modelagem-fisica/restricoes.csv)
- [Índices CSV](../docs/evidencias/modelagem-fisica/indices.csv)

### Configuração do banco

Os scripts SQL estão disponíveis em `database/sql/`.

A configuração das credenciais deve ser realizada no arquivo `.env`, utilizando `.env.example` como referência.

O ambiente pode ser inicializado com `docker compose up -d --build`, a partir da raiz do repositório.

A sequência de criação, migração e carga inicial está detalhada na documentação da modelagem física.

As tabelas auxiliares de revogação de tokens e versionamento de sessões são criadas sob demanda pelo backend e estão documentadas separadamente.

## Entrega acadêmica da AV2

A pasta av2 contém os scripts consolidados e independentes destinados à avaliação do modelo físico de banco de dados.

O DDL acadêmico contempla 23 tabelas, 177 colunas, 98 restrições dos tipos PRIMARY KEY, FOREIGN KEY, CHECK e UNIQUE, além de 57 índices físicos. A validação prática comprovou 76 registros fictícios e 24 testes de integridade aprovados.

Os scripts operacionais existentes na pasta sql permanecem preservados.

- [Documentação e procedimentos de execução](av2/README.md)
- [DDL consolidado](av2/ddl.sql)
- [DML de povoamento](av2/seed_dml.sql)
- [Validação quantitativa](av2/validar_povoamento.sql)
- [Testes de integridade](av2/testes_integridade.sql)
- [Testes das restrições complementares](av2/testes_restricoes_av2.sql)
- [Rastreabilidade da modelagem](av2/rastreabilidade-modelos.md)
- [Evidências definitivas da AV2](../docs/evidencias/av2/entrega-final/README.md)
- [Histórico de evidências](../docs/evidencias/av2/)
