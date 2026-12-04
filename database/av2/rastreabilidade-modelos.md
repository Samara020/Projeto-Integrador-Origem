# Rastreabilidade entre os modelos conceitual, lógico e físico

## 1. Objetivo

Demonstrar a evolução da modelagem de dados do marketplace Origem, preservando as entidades originais e registrando as extensões decorrentes da implementação.

## 2. Modelos de referência

- [Modelo conceitual original](modelos/modelo-conceitual.png)
- [Modelo lógico original](modelos/modelo-logico.png)
- [Modelo físico documentado](../docs/diagrama-fisico.md)
- [DDL consolidado da AV2](ddl.sql)
- [Dicionário de dados](../docs/dicionario-dados.md)
- [Índices e restrições](../docs/indices-e-restricoes.md)

## 3. Entidades originais preservadas

| Modelo lógico | Modelo físico |
|---|---|
| Usuario | usuario |
| Loja | loja |
| Categoria | categoria |
| Produto | produto |
| Estoque | estoque |
| Imagem | imagem |
| Carrinho | carrinho |
| Item_carrinho | item_carrinho |
| Pedido | pedido |
| Item_Pedido | item_pedido |
| Pagamento | pagamento |
| Endereco_de_Entrega | endereco_de_entrega |
| Historico_Pedido | historico_pedido |
| Avaliacao | avaliacao |

As 14 tabelas originais permanecem representadas na estrutura física.

## 4. Evolução da estrutura

| Tabela adicional | Finalidade |
|---|---|
| personalizacao | Solicitações de personalização |
| recuperacao_senha | Recuperação de acesso |
| tentativa_login | Controle de tentativas de autenticação |
| ticket | Atendimento ao usuário |
| ticket_mensagem | Mensagens de suporte |
| fila_evento_pedido | Processamento assíncrono de eventos |
| notificacao_pedido | Persistência de notificações |
| tokens_revogados | Revogação de tokens JWT |
| sessoes_invalidadas_usuario | Invalidação e versionamento de sessões |

O levantamento original do PostgreSQL identificou 21 tabelas. As duas estruturas auxiliares de segurança, criadas sob demanda pelo backend, foram incluídas no DDL acadêmico consolidado, totalizando 23 tabelas.

## 5. Generalização e especialização

As especializações Administrador, Comprador e Artesão são representadas na tabela usuario pelo atributo usuario_tipo.

Essa estratégia preserva a identidade comum dos usuários e evita duplicação dos atributos compartilhados.

As restrições de domínio são implementadas no banco. As permissões específicas e a elegibilidade para determinadas operações também dependem das validações da aplicação.

## 6. Cardinalidades

| Relacionamento | Modelo lógico | Modelo físico |
|---|---|---|
| Usuario - Loja | 0:N | 0:N |
| Usuario - Carrinho | 0:1 | 0:1 |
| Usuario - Avaliacao | 0:N | 0:N |
| Usuario - Pedido | 1:N | 0:N |
| Loja - Produto | 1:N | 0:N |
| Categoria - Produto | 1:N | 0:N |
| Produto - Estoque | 0:1 | 0:1 |
| Produto - Imagem | 1:N | 0:N |
| Carrinho - Item_carrinho | 0:N | 0:N |
| Pedido - Item_pedido | 1:N | 0:N |
| Pedido - Pagamento | 0:N | 0:N |
| Pedido - Historico_pedido | 0:N | 0:N |
| Endereco - Pedido | 0:N | 0:N |
| Produto - Item_carrinho | 0:N | 0:N |
| Produto - Item_pedido | 0:N | 0:N |
| Produto - Avaliacao | 0:N | 0:N |

A participação mínima foi flexibilizada em cinco associações.

Essa diferença permite representar estados intermediários do ciclo de vida das entidades. Por exemplo, compradores podem existir antes da primeira compra e lojas podem existir antes do cadastro de produtos.

As chaves estrangeiras garantem a existência dos registros referenciados. A existência de pelo menos um registro dependente não é garantida exclusivamente por essas chaves.

## 7. Entidades dependentes

As tabelas item_carrinho e item_pedido utilizam chaves primárias compostas pelo identificador da entidade proprietária e pelo número do item.

Essa implementação preserva a identificação dos itens dentro de cada carrinho ou pedido.

## 8. Políticas de exclusão referencial

O DDL consolidado explicita 24 relacionamentos com ON DELETE RESTRICT e preserva um relacionamento com ON DELETE CASCADE.

A política RESTRICT impede a exclusão de registros referenciados quando existem dependências incompatíveis com a operação.

A exclusão em cascata é aplicada entre ticket e ticket_mensagem, refletindo a dependência das mensagens em relação ao atendimento.

O DDL acadêmico utiliza RESTRICT para impedir exclusões de registros referenciados e CASCADE para mensagens dependentes de tickets. O schema Prisma mantém NoAction nas demais associações.

## 9. Resultado da comparação

- Tabelas originais preservadas: 14 de 14.
- Tabelas adicionais: 9.
- Total de tabelas no DDL acadêmico: 23.
- Total de colunas: 177.
- Chaves primárias: 23.
- Chaves estrangeiras: 25.
- Restrições CHECK: 44.
- Restrições UNIQUE: 6.
- Índices físicos: 57.
- Total de restrições PK, FK, CHECK e UNIQUE: 98.
- Registros acadêmicos: 76.
- Testes de integridade aprovados: 24 de 24.

A estrutura física preserva as entidades originais e incorpora extensões funcionais e técnicas. As diferenças de participação mínima estão explicitamente documentadas, sem alegação de equivalência integral das cardinalidades.

## 10. Evidências

- [Execução do DDL](../../docs/evidencias/av2/execucao-ddl.txt)
- [Execução do DML](../../docs/evidencias/av2/execucao-seed.txt)
- [Validação do povoamento](../../docs/evidencias/av2/validacao-povoamento.txt)
- [Testes de integridade](../../docs/evidencias/av2/testes-integridade.txt)
- [Validação após os testes](../../docs/evidencias/av2/validacao-pos-testes.txt)

- [Evidência histórica dos cinco testes complementares anteriores](../../docs/evidencias/av2/testes-integridade-final.txt)
- [Evidência histórica do povoamento anterior - 23 tabelas e 72 registros](../../docs/evidencias/av2/validacao-povoamento-final.txt)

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
