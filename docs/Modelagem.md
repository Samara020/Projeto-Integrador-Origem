## Modelagem Conceitual
<img width="2379" height="1242" alt="Conceitual_1" src="https://github.com/user-attachments/assets/50266de7-ae16-4b42-8712-60bcb5e3a336" />

## Modelo Lógico
<img width="2421" height="1241" alt="Lógico_1" src="https://github.com/user-attachments/assets/0eaf2818-257f-494d-b507-f7ea58270825" />

## Modelo físico

O modelo físico representa a estrutura efetivamente implementada no PostgreSQL, conforme levantamento realizado em 04/12/2026.

- [Diagrama físico atualizado](../database/docs/diagrama-fisico.md)
- [Documentação da modelagem física](../database/docs/modelagem-fisica.md)
- [Dicionário de dados](../database/docs/dicionario-dados.md)
- [Índices e restrições](../database/docs/indices-e-restricoes.md)

## Rastreabilidade da AV2

- [Modelo conceitual original](../database/av2/modelos/modelo-conceitual.png)
- [Modelo lógico original](../database/av2/modelos/modelo-logico.png)
- [Diagrama físico documentado](../database/docs/diagrama-fisico.md)
- [DDL acadêmico consolidado](../database/av2/ddl.sql)
- [Comparação e evolução dos modelos](../database/av2/rastreabilidade-modelos.md)
- [Documentação da AV2](../database/av2/README.md)

A comparação identifica as entidades originais preservadas, as extensões da implementação e as diferenças de cardinalidade mínima entre os modelos.

A versão acadêmica consolidada contempla 23 tabelas, 177 colunas, 98 restrições dos tipos PK, FK, CHECK e UNIQUE, 57 índices físicos e 76 registros fictícios. A validação prática resultou em 24 testes de integridade aprovados.
