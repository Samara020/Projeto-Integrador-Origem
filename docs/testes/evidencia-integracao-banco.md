# Evidência de Integração com Banco de Dados (PostgreSQL)

- **Data:** 2026-11-23
- **Banco de dados de teste:** `origem_teste` (`postgresql://origem_user:***@localhost:5433/origem_teste?schema=public`)
- **Log de referência:** [log-integracao-postgres-2026-11-23.txt](./log-integracao-postgres-2026-11-23.txt)
- **Commit de origem da evidência:** `d3b02320899ad50982616f83537f1f45549fe5c3`
- **Hash Git do arquivo original:** `bd6fa49890498d13a30e400c091e75d2de745cd8`
- **Resultado:** **12/12 suítes aprovadas** e **175/175 testes aprovados** (0 falhas).
- **Tempo de execução registrado no log:** 29,415 segundos.

Em 30/11/2026, o log original foi recuperado do histórico do Git e reintegrado à documentação do projeto. A integridade do conteúdo foi confirmada pela correspondência entre o hash do objeto original e o hash do arquivo recuperado.

A recuperação constitui uma correção documental e não representa uma nova execução dos testes.

## Correções validadas nesta execução
1. **Concorrência no checkout e atualização de status de pedidos (`backend/app/src/repositories/pedido.repository.ts`):**
   - Lock de linha com `FOR UPDATE` em `carrinho` (`id_carrinho`) com releitura dos itens dentro da transação e priorização do preço atual do produto.
   - Lock de linha com `FOR UPDATE` em `pedido` (`id_pedidos`) com bloqueio (`409`) para transições em status finais (`ENTREGUE`, `CANCELADO`) e reposição única de estoque no cancelamento.
2. **Uso único simultâneo de token de redefinição de senha (`backend/app/src/lib/revogacao-token.ts` e `backend/app/src/services/auth.service.ts`):**
   - Implementação de `consumirTokenUsoUnico` com `INSERT INTO tokens_revogados (token_hash, expira_em) VALUES ($1, $2) ON CONFLICT (token_hash) DO NOTHING RETURNING token_hash` antes da alteração da senha.
3. **Ajustes de suítes de integração (`backend/app/tests/pedidos.test.ts` e `backend/app/tests/integracao-persistencia.test.ts`):**
   - Expressão regular de bloqueio global para pedidos com itens de múltiplas/várias lojas e timeout de `15000ms` na transação de lock do carrinho.
   - Teste de uso único simultâneo validando o fluxo via `/auth/recuperar-senha` e `/auth/redefinir-senha` com retorno `[200, 401]`.
  

<img width="1361" height="719" alt="image" src="https://github.com/user-attachments/assets/40158d41-f5a4-4822-a001-6e0462c3cb9e" />

## Revalidação posterior — 30/11/2026

A integração entre o backend e o PostgreSQL foi novamente validada em 30/11/2026, com aprovação de 20/20 suítes e 219/219 testes, sem falhas ou testes ignorados.

- [Relatório de revalidação da integração do banco com o backend](./revalidacao-integracao-banco-backend.md)
- [Log da regressão completa do backend](./evidencias/revalidacao-regressao-completa-backend.txt)

Os resultados de 23/11/2026 e 30/11/2026 correspondem a execuções distintas e devem ser considerados separadamente.