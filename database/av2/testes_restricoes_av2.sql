BEGIN;

SET search_path TO public;

CREATE TEMP TABLE resultado_restricoes (
    teste VARCHAR(10),
    restricao_esperada TEXT,
    restricao_obtida TEXT,
    codigo_sqlstate TEXT,
    resultado VARCHAR(15)
);

DO $$
DECLARE
    caso RECORD;
    v_restricao TEXT;
    v_estado TEXT;
    v_linhas BIGINT;
BEGIN
    FOR caso IN
        SELECT *
        FROM (VALUES
            ('TC09',
             'ck_avaliacao_status_av2',
             'UPDATE avaliacao SET status = ''INVALIDO'''),

            ('TC10',
             'ck_carrinho_status_av2',
             'UPDATE carrinho SET status = ''INVALIDO'''),

            ('TC11',
             'ck_historico_pedido_status_av2',
             'UPDATE historico_pedido SET status = ''INVALIDO'''),

            ('TC12',
             'ck_pagamento_forma_pagamento_av2',
             'UPDATE pagamento SET forma_pagamento = ''INVALIDO'''),

            ('TC13',
             'ck_pagamento_status_av2',
             'UPDATE pagamento SET status = ''INVALIDO'''),

            ('TC14',
             'ck_pedido_status_av2',
             'UPDATE pedido SET status = ''INVALIDO'''),

            ('TC15',
             'ck_personalizacao_status_av2',
             'UPDATE personalizacao SET status = ''INVALIDO'''),

            ('TC16',
             'ck_recuperacao_senha_expiracao_av2',
             'UPDATE recuperacao_senha SET expira_em = criado_em'),

            ('TC17',
             'ck_recuperacao_senha_uso_av2',
             'UPDATE recuperacao_senha SET usado_em = criado_em - INTERVAL ''1 second'''),

            ('TC18',
             'ck_tentativa_login_tentativas_av2',
             'UPDATE tentativa_login SET tentativas = -1'),

            ('TC19',
             'ck_ticket_prioridade_av2',
             'UPDATE ticket SET prioridade = ''INVALIDO'''),

            ('TC20',
             'ck_ticket_status_av2',
             'UPDATE ticket SET status = ''INVALIDO'''),

            ('TC21',
             'ck_ticket_mensagem_autor_av2',
             'UPDATE ticket_mensagem SET autor = ''INVALIDO'''),

            ('TC22',
             'ck_tokens_revogados_expira_em_av2',
             'UPDATE tokens_revogados SET expira_em = 0'),

            ('TC23',
             'ck_sessoes_invalidadas_usuario_invalidado_ate_av2',
             'UPDATE sessoes_invalidadas_usuario SET invalidado_ate = -1'),

            ('TC24',
             'ck_sessoes_invalidadas_usuario_versao_av2',
             'UPDATE sessoes_invalidadas_usuario SET versao_sessao = 0')

        ) AS casos(teste, restricao, comando)
    LOOP
        BEGIN
            EXECUTE caso.comando;

            GET DIAGNOSTICS v_linhas = ROW_COUNT;

            RAISE EXCEPTION USING
                ERRCODE = 'P0002',
                MESSAGE = 'Operacao invalida nao rejeitada';

        EXCEPTION
            WHEN check_violation THEN
                GET STACKED DIAGNOSTICS
                    v_restricao = CONSTRAINT_NAME,
                    v_estado = RETURNED_SQLSTATE;

                INSERT INTO resultado_restricoes
                VALUES (
                    caso.teste,
                    caso.restricao,
                    v_restricao,
                    v_estado,
                    CASE
                        WHEN v_restricao = caso.restricao
                         AND v_estado = '23514'
                        THEN 'APROVADO'
                        ELSE 'REPROVADO'
                    END
                );

            WHEN OTHERS THEN
                GET STACKED DIAGNOSTICS
                    v_restricao = CONSTRAINT_NAME,
                    v_estado = RETURNED_SQLSTATE;

                INSERT INTO resultado_restricoes
                VALUES (
                    caso.teste,
                    caso.restricao,
                    v_restricao,
                    v_estado,
                    'REPROVADO'
                );
        END;
    END LOOP;
END;
$$;

SELECT *
FROM resultado_restricoes
ORDER BY teste;

SELECT
    COUNT(*) AS total_testes,
    COUNT(*) FILTER (
        WHERE resultado = 'APROVADO'
    ) AS aprovados,
    COUNT(*) FILTER (
        WHERE resultado = 'REPROVADO'
    ) AS reprovados
FROM resultado_restricoes;

DO $$
BEGIN
    IF (SELECT COUNT(*) FROM resultado_restricoes) <> 16
       OR EXISTS (
           SELECT 1
           FROM resultado_restricoes
           WHERE resultado <> 'APROVADO'
       )
    THEN
        RAISE EXCEPTION 'Falha na validacao das restricoes AV2';
    END IF;
END;
$$;

ROLLBACK;
