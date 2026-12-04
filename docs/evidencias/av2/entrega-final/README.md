# Evidências definitivas da AV2

## Ambiente de validação

- Projeto: Origem
- SGBD: PostgreSQL 17
- Data: 04/12/2026
- Banco: origem_av2_entrega_final
- Condição inicial: banco vazio, com zero tabelas
- Ambiente: Docker Compose

## Resultados

| Indicador | Resultado |
|---|---:|
| Tabelas povoadas | 23 |
| Registros inseridos | 76 |
| Tabelas aprovadas | 23 |
| Tabelas reprovadas | 0 |
| Testes originais aprovados | 8 |
| Testes complementares aprovados | 16 |
| Total de testes aprovados | 24 |
| Testes reprovados | 0 |
| Registros após os testes | 76 |

## Evidências de execução

| Arquivo | Resultado |
|---|---|
| [01-execucao-ddl.txt](01-execucao-ddl.txt) | Criação integral da estrutura |
| [02-execucao-dml.txt](02-execucao-dml.txt) | Povoamento integral |
| [03-validacao-povoamento.txt](03-validacao-povoamento.txt) | 23 tabelas e 76 registros |
| [04-testes-integridade.txt](04-testes-integridade.txt) | 8 testes aprovados |
| [05-testes-restricoes-av2.txt](05-testes-restricoes-av2.txt) | 16 testes aprovados |
| [06-validacao-pos-testes.txt](06-validacao-pos-testes.txt) | Preservação dos 76 registros |

## Conclusão

Todos os scripts foram executados com código de saída zero.

Os testes de integridade foram executados em transações com ROLLBACK, preservando a massa de dados acadêmica.

Os resultados comprovam a execução independente do DDL e do DML em banco inicialmente vazio, o atendimento ao povoamento mínimo e a aprovação dos 24 cenários de integridade testados.

Os dados são fictícios. Os eventos e notificações representam estados acadêmicos simulados, não a execução efetiva do worker.

As evidências anteriores permanecem preservadas como histórico de desenvolvimento.
