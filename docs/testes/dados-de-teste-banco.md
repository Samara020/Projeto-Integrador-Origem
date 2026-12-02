# Preparação e validação dos dados de teste do banco de dados

## 1. Identificação

- Projeto: Origem
- Área: Banco de Dados
- Cartão: Preparar dados de teste para o banco de dados
- Data da validação: 02/12/2026
- Branch: `refactor/integracao-modulo-recomendacao`
- Banco de dados: PostgreSQL 17.11

## 2. Objetivo

Preparar um conjunto de dados sintéticos para validar a estrutura física, os relacionamentos, as restrições de integridade e os principais cenários de persistência do marketplace Origem, sem depender de dados reais de usuários.

## 3. Refatoração realizada

O arquivo `database/sql/03_seed_teste.sql` foi atualizado para adequar os registros sintéticos às regras atuais do banco de dados.

As alterações contemplaram:

- Correção dos tipos de usuários.
- Adequação das modalidades de produção.
- Atualização dos estados de carrinho e pedido.
- Ampliação dos registros sintéticos.
- Inclusão dos três perfis de usuários.
- Inclusão de produtos aprovados, pendentes e reprovados.
- Inclusão de produtos sem estoque e peças únicas.
- Proteção contra execução em bancos não autorizados.
- Ajuste das sequências de identificadores.
- Preservação da ordem de inserção conforme as dependências entre entidades.
- Execução da carga em transação.

## 4. Isolamento dos ambientes

| Banco | Finalidade |
|---|---|
| `origem_db` | Banco principal da aplicação |
| `origem_dados_teste` | Validação da carga sintética |
| `origem_card19_test` | Execução dos testes automatizados de regressão |

Os testes automatizados foram executados em banco separado, preservando os registros da carga sintética.

## 5. Preparação da estrutura física

Foram executados, na seguinte ordem, os scripts:

1. `01_create_tables.sql`
2. `02_integrity_rules.sql`
3. `04_create_indexes.sql`
4. `07_suporte_exclusao_logica_produto.sql`
5. `08_integracao_persistencia.sql`
6. `11_regras_integridade_complementares.sql`
7. `03_seed_teste.sql`

A estrutura resultante apresentou 19 tabelas e 22 restrições de chave estrangeira.

## 6. Dados sintéticos disponibilizados

| Entidade | Quantidade |
|---|---:|
| Usuários | 3 |
| Categorias | 2 |
| Lojas | 1 |
| Produtos | 5 |
| Estoques | 5 |
| Imagens | 5 |
| Endereços de entrega | 1 |
| Carrinhos | 1 |
| Itens de carrinho | 1 |
| Pedidos | 1 |
| Itens de pedido | 1 |
| Pagamentos | 1 |
| Históricos de pedido | 1 |
| Avaliações | 1 |
| **Total** | **29** |

As tabelas de personalização, recuperação de senha, tentativa de login, ticket e mensagens de ticket permaneceram vazias nesta carga.

## 7. Cenários de produtos

| ID | Cenário | Validação | Estoque |
|---|---|---|---:|
| 9001 | Produto disponível | APROVADA | 5 |
| 9002 | Produto sem estoque | APROVADA | 0 |
| 9003 | Peça única | APROVADA | 1 |
| 9004 | Produto pendente | PENDENTE | 3 |
| 9005 | Produto reprovado | REPROVADA | 3 |

Os cinco cenários representam estados permitidos pela estrutura física, incluindo condições de indisponibilidade e inelegibilidade comercial.

## 8. Validação dos relacionamentos

Foram executadas cinco consultas relacionais, contemplando:

- Produtos, categorias, lojas, artesãos e estoque.
- Pedidos, compradores, endereços, itens e pagamentos.
- Carrinhos e seus itens.
- Avaliações, usuários e produtos.
- Histórico e pedidos.

Todas as consultas retornaram os registros esperados.

O pedido sintético apresentou duas unidades de um produto com preço unitário de R$ 25,00, subtotal de R$ 50,00, frete de R$ 0,00 e pagamento PIX de R$ 50,00.

## 9. Validação das sequências

Foram verificadas as 12 sequências associadas às tabelas preenchidas pelo script de carga.

Todas apresentaram próximo identificador superior ao maior identificador existente.

Também foi realizada uma inserção temporária de categoria, com geração automática do identificador 9003, seguida de ROLLBACK.

A tabela permaneceu com os dois registros originais.

## 10. Cenários negativos

| Teste | Restrição ou regra | Resultado |
|---|---|---|
| Tipo de usuário inválido | ck_usuario_tipo | Aprovado |
| Categoria inexistente | fk_produto_categoria | Aprovado |
| Preço negativo | ck_produto_preco | Aprovado |
| Estoque negativo | ck_estoque_quantidade | Aprovado |
| Estoque superior a uma unidade para peça única | validar_estoque_peca_unica | Aprovado |
| Subtotal inconsistente | ck_item_pedido_subtotal | Aprovado |
| Modalidade de produção inválida | ck_produto_modalidade | Aprovado |

As sete operações inválidas foram rejeitadas pelo PostgreSQL. As consultas posteriores confirmaram a preservação dos valores verificados.

## 11. Testes automatizados

### 11.1. Testes específicos

| Suíte | Testes aprovados |
|---|---:|
| integracao-persistencia.test.ts | 7 |
| recomendacoes-persistencia.test.ts | 9 |
| relacionamentos-integridade.test.ts | 24 |
| revalidacao-integridade.test.ts | 13 |
| **Total** | **53** |

Tempo de execução: 11,108 segundos.

### 11.2. Regressão completa do backend

| Indicador | Resultado |
|---|---:|
| Suítes aprovadas | 22/22 |
| Testes aprovados | 277/277 |
| Testes reprovados | 0 |
| Tempo da execução registrada | 43,974 segundos |
| Código de saída | 0 |

Os 53 testes específicos integram o conjunto de 277 testes automatizados e não foram contabilizados novamente.

## 12. Política e rastreabilidade dos testes

| Indicador | Resultado |
|---|---:|
| Arquivos de teste rastreados | 69/69 |
| Testes críticos conferidos | 9 |
| Testes pulados ou em quarentena | 0 |
| Violações da política | 0 |
| Violações da gestão dos testes | 0 |
| Casos do backlog automatizados | 23/24 |
| Código de saída | 0 |

## 13. Evidências

- `docs/testes/evidencias/dados-de-teste-banco.txt`
- `docs/testes/evidencias/dados-de-teste-backend.txt`
- `docs/testes/evidencias/dados-de-teste-politica.txt`
- `docs/testes/evidencias/dados-de-teste-negativos.txt`
- `docs/testes/evidencias/dados-de-teste-sequencias.txt`

## 14. Limitações

A carga sintética contempla as 14 entidades originais do banco de dados.

As cinco tabelas complementares não receberam registros nessa carga, embora funcionalidades relacionadas sejam contempladas pelos testes automatizados existentes.

A autenticação dos usuários inseridos pelo seed não foi validada especificamente.

As imagens utilizam endereços ilustrativos.

A carga não é idempotente e deve ser executada em banco de teste previamente preparado e vazio.

Os testes automatizados foram executados em banco separado, não diretamente sobre os registros sintéticos.

O estado das issues do GitHub não foi conferido na execução local da política de testes devido à ausência das variáveis de autenticação.

A validação foi realizada localmente em Windows com PostgreSQL executado em container Linux. A execução desta alteração no GitHub Actions permanece pendente.

## 15. Conclusão

A preparação dos dados sintéticos foi concluída e validada localmente.

Foram inseridos 29 registros, verificadas 12 sequências, executadas cinco consultas relacionais e comprovada a rejeição de sete operações inválidas.

A regressão completa do backend apresentou 277 testes aprovados, sem falhas ou violações da política local de testes.

Os resultados demonstram a adequação da carga sintética à estrutura física e às regras de integridade verificadas, dentro do escopo definido para esta validação.