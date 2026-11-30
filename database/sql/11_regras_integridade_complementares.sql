BEGIN;

DO $$
DECLARE
    regra RECORD;
BEGIN
    FOR regra IN
        SELECT *
        FROM (
            VALUES
                ('usuario', 'ck_usuario_tipo',
                 'usuario_tipo IN (''COMPRADOR'', ''ARTESAO'', ''ADMINISTRADOR'')'),

                ('produto', 'ck_produto_modalidade',
                 'modalidade_producao IN (''PECA_UNICA'', ''PRONTA_ENTREGA'', ''SOB_ENCOMENDA'')'),

                ('produto', 'ck_produto_status_validacao',
                 'status_validacao IN (''PENDENTE'', ''APROVADA'', ''REPROVADA'')'),

                ('produto', 'ck_produto_peso',
                 'peso >= 0'),

                ('produto', 'ck_produto_prazo_producao',
                 'prazo_producao_dias >= 0'),

                ('produto', 'ck_produto_capacidade_producao',
                 'capacidade_producao >= 0'),

                ('produto', 'ck_produto_coerencia_peca_unica',
                 'peca_unica = (modalidade_producao = ''PECA_UNICA'')'),

                ('pedido', 'ck_pedido_valor_frete',
                 'valor_frete >= 0'),

                ('personalizacao', 'ck_personalizacao_prazo',
                 'prazo_adicional_dias >= 0'),

                ('personalizacao', 'ck_personalizacao_preco',
                 'preco_adicional >= 0')
        ) AS regras(tabela, restricao, expressao)
    LOOP
        IF NOT EXISTS (
            SELECT 1
            FROM pg_constraint
            WHERE conname = regra.restricao
              AND conrelid = to_regclass(
                  format('public.%I', regra.tabela)
              )
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%s)',
                regra.tabela,
                regra.restricao,
                regra.expressao
            );
        END IF;
    END LOOP;
END;
$$;

COMMIT;