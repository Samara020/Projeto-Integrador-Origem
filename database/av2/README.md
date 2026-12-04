# AV2 — Modelo Físico de Banco de Dados

## 1. Contextualização

O Origem é um marketplace voltado à economia criativa e ao artesanato de Pernambuco, desenvolvido no Projeto Integrador da CESAR School.

A aplicação busca ampliar a visibilidade dos artesãos, facilitar a comercialização de produtos e organizar informações relacionadas a usuários, lojas, produtos, estoque, pedidos, pagamentos, avaliações e atendimento.

Os compradores utilizam o catálogo, os carrinhos, os pedidos e as avaliações. Os artesãos administram suas lojas, produtos, estoques e solicitações de personalização. Os administradores apoiam a gestão e a moderação da plataforma.

A modelagem física busca reduzir riscos de inconsistência, como duplicidade de usuários, referências inexistentes, preços negativos, estoques incompatíveis com peças únicas, estados inválidos de pedidos e pagamentos e exclusões indevidas de registros dependentes.

A utilização de restrições declarativas, chaves compostas, índices e triggers permite proteger a integridade dos dados no próprio PostgreSQL, complementando as validações realizadas pela aplicação.

## 2. Objetivo da entrega

Apresentar a implementação física do banco de dados PostgreSQL, consolidando a estrutura relacional, as restrições de integridade, o povoamento acadêmico e os procedimentos de validação.

## 3. Artefatos

| Arquivo | Finalidade |
|---|---|
| [ddl.sql](ddl.sql) | Criação integral da estrutura física |
| [seed_dml.sql](seed_dml.sql) | Povoamento acadêmico |
| [validar_povoamento.sql](validar_povoamento.sql) | Validação quantitativa dos registros |
| [testes_integridade.sql](testes_integridade.sql) | Oito testes automatizados de integridade |
| [testes_restricoes_av2.sql](testes_restricoes_av2.sql) | 16 testes individualizados das restrições complementares |
| [rastreabilidade-modelos.md](rastreabilidade-modelos.md) | Comparação entre os modelos |

## 4. Modelagem

- [Modelo conceitual original](modelos/modelo-conceitual.png)
- [Modelo lógico original](modelos/modelo-logico.png)
- [Modelo físico documentado](../docs/diagrama-fisico.md)
- [Diagrama físico em SVG](../docs/diagrama-fisico.svg)
- [Dicionário de dados](../docs/dicionario-dados.md)
- [Índices e restrições](../docs/indices-e-restricoes.md)

O modelo lógico original contempla 14 tabelas. A evolução da aplicação acrescentou nove estruturas funcionais e técnicas.

O levantamento físico inicial contempla 21 tabelas, enquanto o DDL acadêmico inclui também as duas tabelas auxiliares de segurança, totalizando 23.

As diferenças de cardinalidade mínima estão registradas no documento de rastreabilidade.

## 5. Ambiente validado

- PostgreSQL 17.11
- Docker e Docker Compose
- Container origem-postgres
- Schema public
- Banco acadêmico isolado

A validação definitiva foi realizada em 04/12/2026 no banco origem_av2_entrega_final, inicialmente vazio.

## 6. Inventário físico

| Elemento | Quantidade |
|---|---:|
| Tabelas | 23 |
| Colunas | 177 |
| Chaves primárias | 23 |
| Chaves estrangeiras | 25 |
| Restrições CHECK | 44 |
| Restrições UNIQUE | 6 |
| Restrições catalogadas (PK, FK, CHECK e UNIQUE) | 98 |
| Índices físicos | 57 |
| Funções | 3 |
| Triggers | 2 |

As restrições NOT NULL são registradas nos atributos das tabelas e não integram a contagem de 98 restrições catalogadas utilizada neste levantamento.

## 7. Decisões de implementação

- Identificadores inteiros com geração automática nas entidades aplicáveis.
- Chaves primárias compostas nas tabelas de itens.
- NUMERIC para valores monetários.
- BOOLEAN para atributos de natureza lógica.
- TIMESTAMP para registros temporais.
- JSONB para informações estruturadas dos eventos.
- NOT NULL para atributos obrigatórios.
- UNIQUE para restrições de unicidade.
- CHECK para validação de domínios e regras semânticas.
- DEFAULT para inicialização de atributos aplicáveis.
- Índices B-tree para apoiar consultas e relacionamentos.
- Triggers para proteção das regras de estoque de peças únicas.

## 8. Integridade referencial

O DDL acadêmico explicita as políticas de exclusão referencial, adotando RESTRICT nas associações protegidas e preservando CASCADE na relação entre tickets e mensagens:

- 24 chaves estrangeiras com ON DELETE RESTRICT.
- Uma chave estrangeira com ON DELETE CASCADE.

A política RESTRICT impede imediatamente a exclusão de registros referenciados quando existem dependências. O schema Prisma operacional mantém NoAction nessas associações. A alteração está restrita ao DDL acadêmico.

A política CASCADE é utilizada entre ticket e ticket_mensagem.

## 9. Procedimento de execução

Execute os comandos a partir da raiz do repositório.

### 9.1. Preparar o ambiente

Caso o arquivo .env ainda não exista:

```powershell
Copy-Item .env.example .env
```

Configure as variáveis locais conforme as instruções do repositório.

```powershell
docker compose up -d --build
docker compose ps
```

### 9.2. Criar um banco acadêmico vazio

Utilize um banco exclusivo para a atividade, sem substituir o banco operacional origem_db.

```powershell
docker exec origem-postgres createdb -U origem_user origem_av2_entrega
```

O banco deve estar vazio antes da execução do DDL. Caso o nome já exista, utilize outro nome disponível.

### 9.3. Copiar os scripts

```powershell
docker cp database/av2/ddl.sql origem-postgres:/tmp/av2-ddl.sql
docker cp database/av2/seed_dml.sql origem-postgres:/tmp/av2-seed.sql
docker cp database/av2/validar_povoamento.sql origem-postgres:/tmp/av2-validar.sql
docker cp database/av2/testes_integridade.sql origem-postgres:/tmp/av2-testes.sql
docker cp database/av2/testes_restricoes_av2.sql origem-postgres:/tmp/av2-restricoes.sql
```

### 9.4. Criar a estrutura

```powershell
docker exec origem-postgres psql -X -v ON_ERROR_STOP=1 -U origem_user -d origem_av2_entrega -f /tmp/av2-ddl.sql
```

### 9.5. Executar o povoamento

```powershell
docker exec origem-postgres psql -X -v ON_ERROR_STOP=1 -U origem_user -d origem_av2_entrega -f /tmp/av2-seed.sql
```

### 9.6. Validar o povoamento

```powershell
docker exec origem-postgres psql -X -v ON_ERROR_STOP=1 -U origem_user -d origem_av2_entrega -f /tmp/av2-validar.sql
```

### 9.7. Executar os testes de integridade

```powershell
docker exec origem-postgres psql -X -v ON_ERROR_STOP=1 -U origem_user -d origem_av2_entrega -f /tmp/av2-testes.sql
docker exec origem-postgres psql -X -v ON_ERROR_STOP=1 -U origem_user -d origem_av2_entrega -f /tmp/av2-restricoes.sql
```

### 9.8. Confirmar a preservação dos dados

```powershell
docker exec origem-postgres psql -X -v ON_ERROR_STOP=1 -U origem_user -d origem_av2_entrega -f /tmp/av2-validar.sql
```

Cada execução deve retornar código de saída zero. O DDL e o seed devem ser executados uma única vez em um banco inicialmente vazio.

## 10. Resultado do povoamento

| Indicador | Resultado |
|---|---:|
| Tabelas povoadas | 23 |
| Registros mínimos exigidos | 69 |
| Registros inseridos | 76 |
| Tabelas aprovadas | 23 |
| Tabelas reprovadas | 0 |

A tabela usuario contém sete registros: três compradores, três artesãos e um administrador. A tabela notificacao_pedido contém seis registros. As demais 21 tabelas contêm três registros cada.

Todos os dados são fictícios e destinados exclusivamente à validação acadêmica.

## 11. Testes de integridade

| ID | Cenário | SQLSTATE | Resultado |
|---|---|---|---|
| TC01 | Chave primária duplicada | 23505 | Aprovado |
| TC02 | Chave estrangeira inexistente | 23503 | Aprovado |
| TC03 | E-mail duplicado | 23505 | Aprovado |
| TC04 | Campo obrigatório nulo | 23502 | Aprovado |
| TC05 | Preço negativo | 23514 | Aprovado |
| TC06 | Estoque inválido de peça única | P0001 | Aprovado |
| TC07 | Exclusão referencial bloqueada | 23503 | Aprovado |
| TC08 | Exclusão em cascata | 00000 | Aprovado |
| TC09 | Status inválido de avaliação | 23514 | Aprovado |
| TC10 | Status inválido de carrinho | 23514 | Aprovado |
| TC11 | Status inválido de histórico | 23514 | Aprovado |
| TC12 | Forma de pagamento inválida | 23514 | Aprovado |
| TC13 | Status inválido de pagamento | 23514 | Aprovado |
| TC14 | Status inválido de pedido | 23514 | Aprovado |
| TC15 | Status inválido de personalização | 23514 | Aprovado |
| TC16 | Expiração inválida da recuperação de senha | 23514 | Aprovado |
| TC17 | Data inválida de utilização da recuperação | 23514 | Aprovado |
| TC18 | Quantidade negativa de tentativas de login | 23514 | Aprovado |
| TC19 | Prioridade inválida de ticket | 23514 | Aprovado |
| TC20 | Status inválido de ticket | 23514 | Aprovado |
| TC21 | Autor inválido de mensagem | 23514 | Aprovado |
| TC22 | Expiração inválida de token revogado | 23514 | Aprovado |
| TC23 | Data negativa de invalidação de sessão | 23514 | Aprovado |
| TC24 | Versão inválida de sessão | 23514 | Aprovado |

Resultado consolidado: 24 testes executados, 24 aprovados e nenhuma reprovação.

Os testes TC09 a TC24 verificam individualmente o nome da restrição violada e o SQLSTATE 23514, evitando aprovações decorrentes de erros não relacionados ao cenário testado.

Os testes foram executados dentro de uma transação com ROLLBACK final.

A validação posterior confirmou a preservação dos 76 registros acadêmicos.

## 12. Coerência dos dados acadêmicos

Os pagamentos correspondem à soma dos subtotais dos itens e dos respectivos valores de frete.

Os estoques foram ajustados para representar as quantidades disponíveis após os pedidos pagos.

Os eventos associados às notificações foram registrados com status CONCLUIDO, representando um estado acadêmico simulado.

Esses dados não representam uma execução real do checkout, do worker ou de serviços externos.

## 13. Evidências de execução

- [Execução do DDL](../../docs/evidencias/av2/execucao-ddl.txt)
- [Execução do DML](../../docs/evidencias/av2/execucao-seed.txt)
- [Validação do povoamento](../../docs/evidencias/av2/validacao-povoamento.txt)
- [Testes de integridade](../../docs/evidencias/av2/testes-integridade.txt)
- [Validação após os testes](../../docs/evidencias/av2/validacao-pos-testes.txt)
- [Validação do estoque](../../docs/evidencias/av2/validacao-estoque.txt)
- [Validação dos eventos](../../docs/evidencias/av2/validacao-eventos.txt)

## 14. Limitações e escopo

Os scripts acadêmicos são independentes dos procedimentos operacionais de inicialização do marketplace.

As estruturas auxiliares de autenticação foram incorporadas ao DDL consolidado conforme suas definições existentes no backend.

A massa acadêmica não deve ser utilizada em produção. As senhas e os tokens são fictícios.

As regras de negócio não garantidas exclusivamente pelas restrições relacionais dependem das validações da aplicação.

## 15. Resultado final da validação técnica

- DDL executado integralmente.
- DML executado integralmente.
- Povoamento mínimo atendido em todas as tabelas.
- 24 testes de integridade aprovados, sendo oito originais e 16 complementares.
- Nenhuma reprovação registrada.
- Dados preservados após os testes.
- Reprodutibilidade comprovada em banco inicialmente vazio.

A apresentação individual em vídeo constitui uma etapa separada da entrega acadêmica.

## Evidências definitivas da entrega

A execução final foi realizada em 04/12/2026 no banco origem_av2_entrega_final, inicialmente vazio.

- [Índice das evidências definitivas](../../docs/evidencias/av2/entrega-final/README.md)
- [Execução do DDL](../../docs/evidencias/av2/entrega-final/01-execucao-ddl.txt)
- [Execução do DML](../../docs/evidencias/av2/entrega-final/02-execucao-dml.txt)
- [Validação do povoamento](../../docs/evidencias/av2/entrega-final/03-validacao-povoamento.txt)
- [Oito testes originais](../../docs/evidencias/av2/entrega-final/04-testes-integridade.txt)
- [16 testes complementares](../../docs/evidencias/av2/entrega-final/05-testes-restricoes-av2.txt)
- [Validação após os testes](../../docs/evidencias/av2/entrega-final/06-validacao-pos-testes.txt)

Resultado: 23 tabelas, 76 registros, 24 testes aprovados e nenhuma reprovação.

As evidências anteriores possuem caráter histórico.
