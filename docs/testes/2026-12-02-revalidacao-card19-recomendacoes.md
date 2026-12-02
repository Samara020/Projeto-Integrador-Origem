# Revalidação do Card 19 — Integração do módulo de recomendação

## 1. Identificação

- Projeto: Origem.
- Data: 02/12/2026.
- Cartão: Integrar o módulo de recomendação à aplicação.
- Branch: `refactor/integracao-modulo-recomendacao`.
- Atividade: Refatoração e reauditoria da integração.

## 2. Objetivo

Revalidar a integração entre frontend, backend, PostgreSQL e módulo de inteligência artificial, garantindo que somente produtos elegíveis sejam apresentados nas recomendações.

## 3. Defeito histórico

Foi identificado anteriormente que produtos reprovados poderiam aparecer nas recomendações quando o cache de validação estivesse vazio.

Uma correção anterior passou a consultar o estado persistido no PostgreSQL. A presente refatoração reforça essa proteção, eliminando a aprovação implícita de produtos cujo status esteja ausente ou nulo.

## 4. Alterações realizadas

### 4.1. Serviço de recomendação

Arquivo: `backend/app/src/services/recomendacao.service.ts`.

O filtro de elegibilidade passou a exigir:

- Status de validação explicitamente igual a APROVADA.
- Produto não pausado.
- Produto não excluído.

Foi preservada a verificação de disponibilidade em estoque para os produtos efetivamente recomendados.

A proteção é aplicada tanto às recomendações produzidas pela IA quanto ao baseline local.

### 4.2. Testes unitários

Arquivo: `backend/app/tests/recomendacoes.unit.test.ts`.

Foram preservados os seis testes anteriores e acrescentados oito cenários de regressão, totalizando 14 testes.

Os novos cenários verificam produtos reprovados, pendentes, pausados, excluídos e com status ausente ou nulo.

### 4.3. Testes de persistência

Arquivo: `backend/app/tests/recomendacoes-persistencia.test.ts`.

Foram implementados nove testes utilizando PostgreSQL real, sem dependência da disponibilidade do módulo de IA.

### 4.4. Isolamento do ambiente

Arquivo: `backend/app/tests/env.ts`.

Foram reforçadas as proteções contra a execução dos testes no banco principal, incluindo:

- Obrigatoriedade de DATABASE_URL_TEST.
- Bloqueio do banco origem_db e dos bancos administrativos do PostgreSQL.
- Verificação de nomes distintos entre o banco principal e o banco de testes.
- Redirecionamento de DATABASE_URL e DIRECT_URL ao banco de testes.
- Desativação do servidor HTTP descartável durante a execução do Jest.

Os testes de persistência também verificam o nome do banco efetivamente conectado antes das operações de limpeza.

## 5. Resultados dos testes automatizados

| Grupo | Suítes | Aprovados | Falhas |
|---|---:|---:|---:|
| Backend completo | 22 | 277 | 0 |
| Frontend — recomendações | 1 | 7 | 0 |
| Integração real com IA | 1 | 6 | 0 |
| Total | 24 | 290 | 0 |

Os 14 testes unitários de recomendação e os nove testes de persistência estão incluídos nos 277 testes do backend, não sendo contabilizados novamente.

Tempo de execução da suíte completa do backend: 50,82 segundos.

## 6. Cenários de persistência

| ID | Cenário | Resultado |
|---|---|---|
| TP01 | Produto aprovado e disponível | Aprovado |
| TP02 | Exclusão de produto reprovado | Aprovado |
| TP03 | Exclusão de produto pendente | Aprovado |
| TP04 | Exclusão de produto pausado | Aprovado |
| TP05 | Exclusão lógica | Aprovado |
| TP06 | Estoque zerado | Aprovado |
| TP07 | Reprovação posterior à recomendação | Aprovado |
| TP08 | Produto reprovado antes da primeira consulta | Aprovado |
| TP09 | Consultas sucessivas após alterações persistidas | Aprovado |

## 7. Regressão em novo processo

Foi utilizado um backend descartável, conectado exclusivamente ao banco origem_card19_test, com integração ao módulo de IA real.

Foram cadastrados três produtos controlados:

| ID | Estado | Finalidade |
|---|---|---|
| 9101 | APROVADA | Referência |
| 9102 | APROVADA | Candidato elegível |
| 9103 | REPROVADA | Candidato inelegível |

Resultado da consulta:

- HTTP 200.
- Fonte: ia.
- Produto 9102 incluído.
- Produto 9103 excluído.
- Produto 9101 excluído das próprias recomendações.
- Ausência de duplicidades.
- Total de recomendações: 1.

O defeito histórico não foi reproduzido nesse cenário.

## 8. Disponibilidade e recuperação

Foi confirmado o funcionamento do baseline local durante a indisponibilidade ou timeout do módulo de IA.

Após a recuperação do serviço, novas consultas voltaram a apresentar a fonte ia, sem necessidade de reinicializar o backend principal.

## 9. Validação do frontend

Foram executados sete testes unitários relacionados à apresentação e ao consumo das recomendações.

Também foi realizada validação visual manual das páginas:

- `/produto/2001`
- `/recomendacoes`

A apresentação foi confirmada pelo responsável pela execução. Não foram anexadas capturas de tela a este relatório.

## 10. Integridade do ambiente

| Verificação | Resultado |
|---|---|
| Banco principal | 15 produtos |
| Banco de testes após limpeza | 0 produtos |
| Backend | Healthy |
| Frontend | Healthy |
| Módulo de IA | Healthy |
| PostgreSQL | Healthy |
| Compilação TypeScript | Sem erros |
| Git diff --check | Sem erros |

## 11. Limitações

- A execução foi realizada em Windows, PowerShell e Docker.
- A execução em Linux e CI ainda não foi comprovada.
- A conferência individual dos 13 critérios originais do cartão permanece pendente.
- Foram identificados alertas de vulnerabilidades em dependências npm, cuja correção não integra o escopo desta refatoração.
- Os testes executados não representam garantia de ausência de defeitos fora dos cenários avaliados.

## 12. Conclusão

A refatoração reforçou a elegibilidade dos produtos recomendados, eliminando a aprovação implícita de registros com status ausente ou nulo.

Os 290 testes automatizados executados foram aprovados. O defeito histórico não foi reproduzido no cenário controlado com PostgreSQL e IA real.

Não foram identificadas regressões nas funcionalidades cobertas pela suíte executada.

A implementação encontra-se tecnicamente validada no ambiente local, restando a conferência integral dos critérios originais do cartão e a publicação das alterações no repositório.

## Revalidação após falha no GitHub Actions

A execução inicial no GitHub Actions identificou falhas relacionadas ao isolamento da variável de ambiente `RECOMENDACAO_API_URL`.

A exclusão da variável permitia que o cliente do módulo de IA recuperasse o valor originalmente carregado pelo arquivo de configuração, mantendo a integração habilitada nos cenários destinados exclusivamente ao baseline.

A correção consistiu na atribuição explícita de uma string vazia nos testes unitários e de persistência, preservando a restauração da configuração original após cada teste.

A revalidação local foi executada com `RECOMENDACAO_API_URL=http://localhost:3001`, reproduzindo essa condição de configuração do ambiente de integração contínua.

Resultados:

- Testes unitários de recomendação: 14/14 aprovados.
- Testes de persistência: 9/9 aprovados.
- Suíte completa do backend: 22/22 suítes e 277/277 testes aprovados.
- Tempo de execução da suíte completa: 45,85 segundos.
- Código de saída: 0.
- Nenhuma alteração adicional no código de produção.

A evidência atualizada encontra-se em `docs/testes/evidencias/card19-backend.txt`.

A aprovação definitiva no GitHub Actions permanece condicionada à execução do pipeline após a publicação da correção.