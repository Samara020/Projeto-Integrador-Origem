BEGIN;

CREATE TEMP TABLE resultado_povoamento (
    tabela TEXT PRIMARY KEY,
    quantidade BIGINT NOT NULL
) ON COMMIT DROP;

DO $$
DECLARE
    r RECORD;
    v_total BIGINT;
BEGIN
    FOR r IN
        SELECT table_schema, table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
        ORDER BY table_name
    LOOP
        EXECUTE format(
            'SELECT COUNT(*) FROM %I.%I',
            r.table_schema, r.table_name
        ) INTO v_total;

        INSERT INTO resultado_povoamento
        VALUES (r.table_name, v_total);
    END LOOP;
END;
$$;

SELECT
    tabela,
    quantidade,
    CASE
        WHEN quantidade >= 3 THEN 'APROVADO'
        ELSE 'REPROVADO'
    END AS resultado
FROM resultado_povoamento
ORDER BY tabela;

SELECT
    COUNT(*) AS total_tabelas,
    SUM(quantidade) AS total_registros,
    COUNT(*) FILTER (WHERE quantidade >= 3) AS tabelas_aprovadas,
    COUNT(*) FILTER (WHERE quantidade < 3) AS tabelas_reprovadas
FROM resultado_povoamento;

DO $$
BEGIN
    IF (SELECT COUNT(*) FROM resultado_povoamento) <> 23 THEN
        RAISE EXCEPTION 'Quantidade de tabelas diferente de 23';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM resultado_povoamento
        WHERE quantidade < 3
    ) THEN
        RAISE EXCEPTION 'Povoamento minimo nao atendido';
    END IF;


END;
$$;

COMMIT;
