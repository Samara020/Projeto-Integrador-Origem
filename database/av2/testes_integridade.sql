BEGIN;

SET search_path TO public;

CREATE TEMP TABLE resultado_testes (
    teste VARCHAR(10) PRIMARY KEY,
    descricao TEXT NOT NULL,
    resultado VARCHAR(20) NOT NULL,
    codigo_sqlstate VARCHAR(5),
    detalhe TEXT
) ON COMMIT DROP;

DO $$
DECLARE
    v_estado TEXT;
    v_mensagem TEXT;
BEGIN
    BEGIN
        UPDATE usuario
        SET id_usuario = 1
        WHERE id_usuario = 2;

        RAISE EXCEPTION 'TC01: PK duplicada foi aceita';
    EXCEPTION
        WHEN unique_violation THEN
            GET STACKED DIAGNOSTICS
                v_estado = RETURNED_SQLSTATE,
                v_mensagem = MESSAGE_TEXT;

            INSERT INTO resultado_testes
            VALUES ('TC01', 'PRIMARY KEY duplicada',
                    'APROVADO', v_estado, v_mensagem);
    END;

    BEGIN
        UPDATE produto
        SET fk_categoria_id_categoria = 999999
        WHERE id_produto = 1;

        RAISE EXCEPTION 'TC02: FK inexistente foi aceita';
    EXCEPTION
        WHEN foreign_key_violation THEN
            GET STACKED DIAGNOSTICS
                v_estado = RETURNED_SQLSTATE,
                v_mensagem = MESSAGE_TEXT;

            INSERT INTO resultado_testes
            VALUES ('TC02', 'FOREIGN KEY inexistente',
                    'APROVADO', v_estado, v_mensagem);
    END;

    BEGIN
        UPDATE usuario
        SET email = 'comprador1@example.com'
        WHERE id_usuario = 2;

        RAISE EXCEPTION 'TC03: E-mail duplicado foi aceito';
    EXCEPTION
        WHEN unique_violation THEN
            GET STACKED DIAGNOSTICS
                v_estado = RETURNED_SQLSTATE,
                v_mensagem = MESSAGE_TEXT;

            INSERT INTO resultado_testes
            VALUES ('TC03', 'UNIQUE de e-mail',
                    'APROVADO', v_estado, v_mensagem);
    END;

    BEGIN
        UPDATE usuario
        SET nome = NULL
        WHERE id_usuario = 1;

        RAISE EXCEPTION 'TC04: Nome nulo foi aceito';
    EXCEPTION
        WHEN not_null_violation THEN
            GET STACKED DIAGNOSTICS
                v_estado = RETURNED_SQLSTATE,
                v_mensagem = MESSAGE_TEXT;

            INSERT INTO resultado_testes
            VALUES ('TC04', 'NOT NULL de nome',
                    'APROVADO', v_estado, v_mensagem);
    END;

    BEGIN
        UPDATE produto
        SET preco = -10.00
        WHERE id_produto = 1;

        RAISE EXCEPTION 'TC05: Preco negativo foi aceito';
    EXCEPTION
        WHEN check_violation THEN
            GET STACKED DIAGNOSTICS
                v_estado = RETURNED_SQLSTATE,
                v_mensagem = MESSAGE_TEXT;

            INSERT INTO resultado_testes
            VALUES ('TC05', 'CHECK de preco',
                    'APROVADO', v_estado, v_mensagem);
    END;

    BEGIN
        UPDATE estoque
        SET quantidade_disponivel = 2
        WHERE fk_produto_id_produto = 1;
    EXCEPTION
        WHEN check_violation OR raise_exception THEN
            GET STACKED DIAGNOSTICS
                v_estado = RETURNED_SQLSTATE,
                v_mensagem = MESSAGE_TEXT;

            INSERT INTO resultado_testes
            VALUES ('TC06', 'Estoque de peca unica',
                    'APROVADO', v_estado, v_mensagem);
    END;

    IF NOT EXISTS (
        SELECT 1 FROM resultado_testes
        WHERE teste = 'TC06'
    ) THEN
        RAISE EXCEPTION 'TC06: Estoque invalido foi aceito';
    END IF;

    BEGIN
        DELETE FROM usuario
        WHERE id_usuario = 1;

        RAISE EXCEPTION 'TC07: Exclusao referencial foi aceita';
    EXCEPTION
        WHEN foreign_key_violation THEN
            GET STACKED DIAGNOSTICS
                v_estado = RETURNED_SQLSTATE,
                v_mensagem = MESSAGE_TEXT;

            INSERT INTO resultado_testes
            VALUES ('TC07', 'ON DELETE NO ACTION',
                    'APROVADO', v_estado, v_mensagem);
    END;
END;
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ticket_mensagem
        WHERE fk_ticket_id_ticket = 1
    ) THEN
        RAISE EXCEPTION 'TC08: Mensagem inicial inexistente';
    END IF;

    DELETE FROM ticket
    WHERE id_ticket = 1;

    IF EXISTS (
        SELECT 1 FROM ticket
        WHERE id_ticket = 1
    ) THEN
        RAISE EXCEPTION 'TC08: Ticket nao excluido';
    END IF;

    IF EXISTS (
        SELECT 1 FROM ticket_mensagem
        WHERE fk_ticket_id_ticket = 1
    ) THEN
        RAISE EXCEPTION 'TC08: CASCADE nao executado';
    END IF;

    INSERT INTO resultado_testes
    VALUES (
        'TC08',
        'ON DELETE CASCADE',
        'APROVADO',
        '00000',
        'Ticket e mensagens dependentes excluidos'
    );
END;
$$;

SELECT
    teste,
    descricao,
    resultado,
    codigo_sqlstate,
    detalhe
FROM resultado_testes
ORDER BY teste;

SELECT
    COUNT(*) AS total_testes,
    COUNT(*) FILTER (
        WHERE resultado = 'APROVADO'
    ) AS aprovados,
    COUNT(*) FILTER (
        WHERE resultado <> 'APROVADO'
    ) AS reprovados
FROM resultado_testes;

DO $$
BEGIN
    IF (
        SELECT COUNT(*)
        FROM resultado_testes
        WHERE resultado = 'APROVADO'
    ) <> 8 THEN
        RAISE EXCEPTION 'Nem todos os testes foram aprovados';
    END IF;
END;
$$;

ROLLBACK;
