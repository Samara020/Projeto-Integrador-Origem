-- 14_indices_catalogo_e_otimizacao.sql
-- Índices parciais justificados por EXPLAIN (ANALYZE, BUFFERS) sobre massa
-- representativa (40.014 produtos), voltados às consultas públicas do catálogo.
-- Candidatos avaliados e descartados por não apresentarem ganho estão
-- documentados em docs/cache-e-otimizacao-consultas.md.
-- Idempotente: pode ser reaplicado com segurança em bancos já migrados.

-- Ordenação e filtro por preço no catálogo público (GET /produtos?ordenar=menor-preco|maior-preco&precoMax=...).
-- Elimina Seq Scan + top-N heapsort (16,94 ms / 899 buffers -> 0,15 ms / 12 buffers).
CREATE INDEX IF NOT EXISTS idx_produto_catalogo_preco
    ON produto (preco, id_produto DESC)
    WHERE NOT excluido AND NOT pausado AND status_validacao = 'APROVADA';

-- Filtro por técnica artesanal (GET /produtos?tecnica=...) e listagem de técnicas distintas (GET /tecnicas).
-- Converte Seq Scan + HashAggregate (13,91 ms / 896 buffers) em Index Only Scan com Heap Fetches: 0 (4,97 ms / 26 buffers).
CREATE INDEX IF NOT EXISTS idx_produto_catalogo_tecnica
    ON produto (tecnica)
    WHERE NOT excluido AND NOT pausado AND status_validacao = 'APROVADA';
