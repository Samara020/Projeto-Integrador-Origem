-- 12_indices_desempenho_consultas.sql
-- Índices parciais para as consultas mais frequentes do painel administrativo,
-- identificadas por EXPLAIN (ANALYZE, BUFFERS) sobre massa representativa.
-- Idempotente: pode rodar em bancos já migrados.

-- Fila de moderação de avaliações (listagem por status ou por motivo, sempre
-- ordenada por data) e contagem de denúncias pendentes do dashboard.
-- O predicado cobre as duas formas de filtro usadas pela aplicação; a ordem
-- por data evita varrer a tabela inteira em cada abertura da fila.
CREATE INDEX IF NOT EXISTS idx_avaliacao_fila_moderacao_data
    ON avaliacao (data_avaliacao DESC)
    WHERE motivo IS NOT NULL OR status = 'EM_MODERACAO';

-- Contagem de produtos aguardando validação no dashboard do administrador.
-- Índice enxuto apenas com a chave, restrito às linhas relevantes, para
-- permitir Index Only Scan no COUNT.
CREATE INDEX IF NOT EXISTS idx_produto_pendente_validacao
    ON produto (id_produto)
    WHERE status_validacao = 'PENDENTE' AND NOT excluido;
