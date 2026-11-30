# Relacionamentos e Regras de Integridade do Banco de Dados

**Projeto:** Origem — Marketplace da Economia Criativa e do Artesanato de Pernambuco
**Data:** 30/11/2026
**Branch:** `refactor/validacao-integracao-banco-backend`
**SGBD:** PostgreSQL 17
**ORM:** Prisma
**Status:** Implementado e validado em ambiente local de testes.

## 1. Objetivo

Garantir que o banco de dados do Origem impeça registros inconsistentes, preserve os relacionamentos entre as entidades e assegure o cumprimento das regras de integridade estrutural e de negócio implementadas.

## 2. Escopo

A atividade contempla:

- Validação dos relacionamentos entre as tabelas.
- Verificação das chaves estrangeiras.
- Análise das ações de exclusão e atualização de referências.
- Verificação das restrições de unicidade.
- Validação dos campos obrigatórios.
- Validação dos domínios de valores.
- Implementação de restrições complementares.
- Execução de testes de operações inválidas.
- Regressão completa do backend.

## 3. Ambiente de validação

| Componente | Configuração |
|---|---|
| Banco de dados | PostgreSQL 17 |
| Container | origem-postgres |
| Porta local | 5433 |
| Banco de referência | origem_revalidacao_base |
| Banco de testes | origem_revalidacao |
| ORM | Prisma |
| Framework de testes | Jest |
| Linguagem do backend | TypeScript |
| Sistema operacional | Windows |
| Terminal | PowerShell |

Os testes foram executados em banco isolado, com verificação prévia das variáveis de conexão, evitando a execução das operações de limpeza sobre o banco principal `origem_db`.

## 4. Relacionamentos entre as entidades

Foram identificadas e verificadas estruturalmente 22 chaves estrangeiras no banco de dados.

| Entidade dependente | Entidade referenciada | ON DELETE | ON UPDATE |
|---|---|---|---|
| loja | usuario | NO ACTION | NO ACTION |
| produto | categoria | NO ACTION | NO ACTION |
| produto | loja | NO ACTION | NO ACTION |
| produto | usuario | NO ACTION | NO ACTION |
| estoque | produto | NO ACTION | NO ACTION |
| imagem | produto | NO ACTION | NO ACTION |
| carrinho | usuario | NO ACTION | NO ACTION |
| item_carrinho | carrinho | NO ACTION | NO ACTION |
| item_carrinho | produto | NO ACTION | NO ACTION |
| pedido | endereco_de_entrega | NO ACTION | NO ACTION |
| pedido | usuario | NO ACTION | NO ACTION |
| item_pedido | pedido | NO ACTION | NO ACTION |
| item_pedido | produto | NO ACTION | NO ACTION |
| pagamento | pedido | NO ACTION | NO ACTION |
| avaliacao | produto | NO ACTION | NO ACTION |
| avaliacao | usuario | NO ACTION | NO ACTION |
| historico_pedido | pedido | NO ACTION | NO ACTION |
| recuperacao_senha | usuario | NO ACTION | NO ACTION |
| ticket | usuario | NO ACTION | NO ACTION |
| ticket_mensagem | ticket | CASCADE | NO ACTION |
| personalizacao | produto | NO ACTION | NO ACTION |
| personalizacao | usuario | NO ACTION | NO ACTION |

Os relacionamentos foram confrontados com as definições existentes no arquivo `backend/app/prisma/schema.prisma`.

## 5. Integridade referencial

A integridade referencial é assegurada pelas restrições FOREIGN KEY existentes no PostgreSQL.

Essas restrições impedem a criação de referências para registros inexistentes e protegem os vínculos entre usuários, lojas, produtos, estoques, carrinhos, pedidos, pagamentos e demais entidades.

A rejeição de referências inexistentes foi comprovada por teste automatizado, com retorno do código Prisma P2003.

O inventário estrutural não identificou restrições não validadas no momento da consulta.

## 6. Comportamento de exclusão e atualização

### 6.1. Exclusão de registros referenciados

Das 22 chaves estrangeiras identificadas, 21 utilizam ON DELETE NO ACTION.

Essa configuração impede a exclusão de registros que possuam referências dependentes, enquanto essas referências permanecerem existentes.

O comportamento foi comprovado mediante tentativa de exclusão de usuário vinculado a uma loja.

### 6.2. Atualização de referências

As 22 chaves estrangeiras utilizam ON UPDATE NO ACTION.

O comportamento foi comprovado mediante tentativa de alteração da chave primária de usuário referenciado por uma loja.

A operação foi rejeitada pelo PostgreSQL com SQLSTATE 23503.

### 6.3. Exclusão em cascata

O relacionamento entre `ticket_mensagem` e `ticket` utiliza ON DELETE CASCADE.

O teste automatizado confirmou que a exclusão de um ticket remove suas mensagens dependentes, preservando o usuário associado.

## 7. Restrições de unicidade

Foram identificadas quatro restrições UNIQUE e 26 índices únicos, incluindo os índices associados às chaves primárias.

| Restrição ou índice | Finalidade |
|---|---|
| uq_usuario_email | Impedir duplicidade de e-mail |
| uq_carrinho_usuario | Impedir múltiplos carrinhos para o mesmo usuário |
| uq_estoque_produto | Impedir múltiplos registros de estoque para o mesmo produto |
| uq_recuperacao_token | Impedir duplicidade de token de recuperação |
| uq_pagamento_chave_idempotencia | Impedir duplicidade de chave de idempotência não nula |

Também foram verificadas as chaves primárias compostas:

- item_carrinho: identificador do carrinho e número do item.
- item_pedido: identificador do pedido e número do item.

Os testes automatizados confirmaram a rejeição de duplicidades mediante o código Prisma P2002.

O índice de idempotência de pagamento também permite múltiplos valores nulos, conforme o comportamento esperado.

## 8. Campos obrigatórios e domínios de valores

### 8.1. Campos obrigatórios

O inventário estrutural identificou 109 colunas com obrigatoriedade NOT NULL.

A atuação dessa restrição foi comprovada por tentativa de atribuição de valor nulo ao campo obrigatório `nome` da entidade usuario.

A operação foi rejeitada com SQLSTATE 23502.

### 8.2. Restrições CHECK existentes

Antes da implementação complementar, foram identificadas 11 restrições CHECK.

| Restrição | Regra |
|---|---|
| endereco_de_entrega_cpf_check | CPF com 11 dígitos numéricos |
| ck_produto_preco | Preço não negativo |
| ck_estoque_quantidade | Quantidade disponível não negativa |
| ck_estoque_reposicao | Ponto de reposição não negativo |
| ck_item_carrinho_preco | Preço unitário não negativo |
| ck_item_carrinho_quantidade | Quantidade superior a zero |
| ck_item_pedido_preco | Preço unitário não negativo |
| ck_item_pedido_quantidade | Quantidade superior a zero |
| ck_item_pedido_subtotal | Subtotal igual ao preço unitário multiplicado pela quantidade |
| ck_pagamento_valor | Valor do pagamento não negativo |
| ck_avaliacao_nota | Nota entre 1 e 5 |

A validação do CPF no banco verifica seu formato numérico, não a validade matemática dos dígitos verificadores.

## 9. Regras complementares implementadas

Foi criado o script:

`database/sql/11_regras_integridade_complementares.sql`

O script adiciona dez restrições CHECK complementares.

| Restrição | Regra implementada |
|---|---|
| ck_usuario_tipo | COMPRADOR, ARTESAO ou ADMINISTRADOR |
| ck_produto_modalidade | PECA_UNICA, PRONTA_ENTREGA ou SOB_ENCOMENDA |
| ck_produto_status_validacao | PENDENTE, APROVADA ou REPROVADA |
| ck_produto_peso | Peso não negativo |
| ck_produto_prazo_producao | Prazo de produção não negativo, quando informado |
| ck_produto_capacidade_producao | Capacidade de produção não negativa, quando informada |
| ck_produto_coerencia_peca_unica | Correspondência entre modalidade de produção e indicador de peça única |
| ck_pedido_valor_frete | Valor do frete não negativo |
| ck_personalizacao_prazo | Prazo adicional não negativo |
| ck_personalizacao_preco | Preço adicional não negativo |

As restrições de frete e personalização foram acrescentadas como medidas complementares de proteção da consistência dos dados.

A implementação utiliza verificação da existência das restrições antes de sua criação, permitindo a reaplicação do script sem duplicação das restrições.

A execução inicial e a reaplicação foram realizadas com sucesso no banco de testes.

Após a implementação, o banco passou a possuir 21 restrições CHECK.

### 9.1. Regras de estoque para peças únicas

Foram preservados os gatilhos existentes responsáveis por:

- Impedir estoque superior a uma unidade para produtos classificados como peça única.
- Impedir a transformação de produto com estoque superior a uma unidade em peça única.

Os testes existentes foram adaptados para manter a coerência entre `peca_unica` e `modalidade_producao`.

### 9.2. Integração com a inicialização do banco

O novo script foi incluído nos seguintes arquivos:

- `backend/app/src/lib/setup-db.ts`
- `backend/app/tests/setup.ts`
- `.github/scripts/preparar-runtime-e2e.sh`

A inclusão permite a aplicação das restrições nos fluxos configurados de inicialização do backend, preparação dos testes automatizados e preparação do ambiente E2E.

A execução completa do ambiente E2E não integra os resultados desta rodada.

## 10. Testes automatizados

### 10.1. Testes adaptados

Foram ajustados os arquivos:

- `backend/app/tests/revalidacao-integridade.test.ts`
- `backend/app/tests/produtos.test.ts`

As alterações adequaram os dados utilizados nos testes à nova restrição de coerência entre modalidade de produção e indicador de peça única.

Os objetivos e cenários negativos dos testes existentes foram preservados.

### 10.2. Testes complementares

Foi criado o arquivo:

`backend/app/tests/relacionamentos-integridade.test.ts`

| Grupo de validação | Testes | Aprovados |
|---|---:|---:|
| Novas restrições CHECK | 10 | 10 |
| Restrições CHECK anteriores | 6 | 6 |
| Exclusão e atualização NO ACTION | 2 | 2 |
| Exclusão CASCADE | 1 | 1 |
| Restrições UNIQUE | 3 | 3 |
| Chaves primárias compostas | 2 | 2 |
| Total | 24 | 24 |

Os testes CHECK verificam o SQLSTATE 23514 e o nome da restrição responsável pela rejeição da operação.

### 10.3. Códigos de erro verificados

| Código | Significado |
|---|---|
| P2002 | Violação de unicidade |
| P2003 | Violação de chave estrangeira |
| P2010 | Falha em operação SQL direta |
| P2025 | Registro necessário à operação não encontrado |
| 23502 | Violação de NOT NULL |
| 23503 | Violação de FOREIGN KEY |
| 23514 | Violação de CHECK |
| P0001 | Exceção explícita emitida por regra procedural |

### 10.4. Resultados das execuções

| Execução | Suítes aprovadas | Testes aprovados | Tempo |
|---|---:|---:|---:|
| Testes complementares | 1/1 | 24/24 | 3,731 s |
| Testes adaptados | 2/2 | 30/30 | 5,565 s |
| Regressão completa | 21/21 | 243/243 | 39,388 s |

Todas as execuções apresentaram código de saída zero.

Os resultados das execuções parciais estão incluídos na regressão completa e não devem ser contabilizados cumulativamente.

A compilação TypeScript dos testes e o build do backend também foram concluídos com sucesso.

### 10.5. Comandos de reprodução

Executar a partir do diretório `backend/app`, após configurar e confirmar o isolamento do banco de testes:

```powershell
npm test -- --runTestsByPath tests/relacionamentos-integridade.test.ts
```

```powershell
npm test -- --runTestsByPath tests/revalidacao-integridade.test.ts tests/produtos.test.ts
```

```powershell
npm test -- --verbose --no-colors
```

```powershell
npx tsc --project tests/tsconfig.json --noEmit
```

```powershell
npm run build
```

## 11. Evidências de execução

As evidências estão armazenadas no diretório:

`docs/testes/evidencias/relacionamentos-integridade/`

| Arquivo | Conteúdo |
|---|---|
| 01-chaves-estrangeiras.txt | Inventário das chaves estrangeiras |
| 02-acoes-referenciais.txt | Ações de exclusão e atualização |
| 03-restricoes.txt | Inventário inicial das restrições |
| 04-indices-unicos.txt | Índices únicos |
| 05-campos-obrigatorios.txt | Colunas NOT NULL |
| 06-restricoes-check.txt | Restrições CHECK anteriores |
| 07-gatilhos.txt | Gatilhos de integridade |
| 08-restricoes-nao-validadas.txt | Consulta de restrições não validadas |
| 09-aplicacao-restricoes.txt | Aplicação do script complementar |
| 10-idempotencia.txt | Reaplicação do script |
| 11-restricoes-check-final.txt | Restrições CHECK após implementação |
| 12-testes-complementares.txt | Execução dos 24 novos testes |
| 13-testes-adaptados.txt | Execução dos 30 testes adaptados |
| 14-regressao-completa-backend.txt | Regressão com 243 testes |

Os arquivos foram normalizados para UTF-8, sem BOM, com padronização das quebras de linha.

## 12. Rastreabilidade dos requisitos

| Requisito do cartão | Evidência de atendimento | Situação |
|---|---|---|
| Validar os relacionamentos entre as tabelas | Inventário das 22 chaves estrangeiras e comparação com Prisma | Atendido |
| Implementar as regras de integridade referencial | Restrições FOREIGN KEY e teste de referência inexistente | Atendido |
| Definir o comportamento de exclusão e atualização das referências | Inventário das ações referenciais e testes NO ACTION e CASCADE | Atendido |
| Impedir duplicidades em campos que exigem unicidade | Restrições UNIQUE, índices únicos e testes de duplicidade | Atendido |
| Validar campos obrigatórios e domínios de valores | Inventário NOT NULL e restrições CHECK | Atendido |
| Verificar regras relacionadas a usuários, produtos, pedidos e estoque | Restrições complementares, gatilhos e testes automatizados | Atendido |
| Testar operações inválidas para confirmar a atuação das restrições | Testes de integridade anteriores e 24 novos testes | Atendido |

## 13. Limitações e conclusão

### 13.1. Limitações

- A validação foi realizada em ambiente local com banco de testes isolado.
- Não foi executada uma validação em ambiente de produção.
- A execução completa dos testes E2E não foi realizada nesta rodada.
- O serviço externo de IA apresentou indisponibilidade durante a regressão, sendo utilizado o mecanismo alternativo local.
- As 22 chaves estrangeiras foram verificadas estruturalmente, mas não foram submetidas individualmente a testes negativos.
- As 109 colunas obrigatórias foram inventariadas, sem execução individual de testes de nulidade para cada coluna.
- A validação de integridade não substitui testes específicos de desempenho, segurança ou cobertura integral das regras de negócio.

### 13.2. Conclusão

A atividade consolidou a integridade estrutural e referencial do banco de dados do Origem, preservando os relacionamentos existentes e acrescentando dez restrições CHECK complementares.

Foram implementados e aprovados 24 novos testes automatizados, abrangendo domínios de valores, unicidade, chaves primárias compostas e ações referenciais.

A regressão completa do backend apresentou 243 testes aprovados, distribuídos em 21 suítes, sem falhas.

Os sete requisitos do cartão foram atendidos dentro do escopo de implementação e validação definido, com evidências registradas no repositório.

As alterações foram desenvolvidas na branch `refactor/validacao-integracao-banco-backend`, sem integração à branch main nesta etapa.
