BEGIN;

SET search_path TO public;
SET TIME ZONE 'UTC';

INSERT INTO usuario
(id_usuario, nome, email, senha, usuario_tipo)
OVERRIDING SYSTEM VALUE
VALUES
(1, 'Comprador Academico 1', 'comprador1@example.com', 'HASH_FICTICIO_AV2_1', 'COMPRADOR'),
(2, 'Comprador Academico 2', 'comprador2@example.com', 'HASH_FICTICIO_AV2_2', 'COMPRADOR'),
(3, 'Comprador Academico 3', 'comprador3@example.com', 'HASH_FICTICIO_AV2_3', 'COMPRADOR'),
(4, 'Artesao Academico 1', 'artesao1@example.com', 'HASH_FICTICIO_AV2_4', 'ARTESAO'),
(5, 'Artesao Academico 2', 'artesao2@example.com', 'HASH_FICTICIO_AV2_5', 'ARTESAO'),
(6, 'Artesao Academico 3', 'artesao3@example.com', 'HASH_FICTICIO_AV2_6', 'ARTESAO'),
(7, 'Administrador Academico', 'administrador@example.com', 'HASH_FICTICIO_AV2_7', 'ADMINISTRADOR');

INSERT INTO categoria
(id_categoria, nome, descricao)
OVERRIDING SYSTEM VALUE
VALUES
(1, 'Ceramica', 'Pecas artesanais em barro'),
(2, 'Textil', 'Produtos artesanais em tecido'),
(3, 'Madeira', 'Produtos artesanais em madeira');

INSERT INTO loja
(id_loja, nome, descricao, fk_usuario_id_usuario, regiao)
OVERRIDING SYSTEM VALUE
VALUES
(1, 'Atelie do Agreste', 'Loja academica de ceramica', 4, 'Caruaru'),
(2, 'Atelie do Recife', 'Loja academica textil', 5, 'Recife'),
(3, 'Atelie do Sertao', 'Loja academica de madeira', 6, 'Sertao');

INSERT INTO produto
(id_produto, nome, descricao, tecnica, preco, origem,
 modalidade_producao, peca_unica, fk_loja_id_loja,
 fk_categoria_id_categoria, sku, peso)
OVERRIDING SYSTEM VALUE
VALUES
(1, 'Vaso artesanal', 'Vaso decorativo', 'Modelagem manual',
 120.00, 'Caruaru', 'PECA_UNICA', TRUE, 1, 1, 'AV2-001', 1.20),
(2, 'Bolsa artesanal', 'Bolsa em tecido', 'Bordado',
 80.00, 'Recife', 'PRONTA_ENTREGA', FALSE, 2, 2, 'AV2-002', 0.40),
(3, 'Escultura artesanal', 'Escultura decorativa', 'Entalhe',
 150.00, 'Sertao', 'SOB_ENCOMENDA', FALSE, 3, 3, 'AV2-003', 2.00);

INSERT INTO estoque
(id_estoque, quantidade_disponivel, ponto_reposicao, fk_produto_id_produto)
OVERRIDING SYSTEM VALUE
VALUES
(1, 1, 0, 1),
(2, 10, 2, 2),
(3, 5, 1, 3);

INSERT INTO imagem
(id_imagem, url, fk_produto_id_produto)
OVERRIDING SYSTEM VALUE
VALUES
(1, 'https://example.com/vaso.jpg', 1),
(2, 'https://example.com/bolsa.jpg', 2),
(3, 'https://example.com/escultura.jpg', 3);

INSERT INTO endereco_de_entrega
(id_endereco, logradouro, bairro, cidade, cpf)
OVERRIDING SYSTEM VALUE
VALUES
(1, 'Endereco Ficticio 1', 'Bairro Academico', 'Recife', '00000000001'),
(2, 'Endereco Ficticio 2', 'Bairro Academico', 'Caruaru', '00000000002'),
(3, 'Endereco Ficticio 3', 'Bairro Academico', 'Petrolina', '00000000003');

INSERT INTO carrinho
(id_carrinho, status, data_criacao, fk_usuario_id_usuario)
OVERRIDING SYSTEM VALUE
VALUES
(1, 'ATIVO', CURRENT_TIMESTAMP, 1),
(2, 'ATIVO', CURRENT_TIMESTAMP, 2),
(3, 'ATIVO', CURRENT_TIMESTAMP, 3);

INSERT INTO item_carrinho
(numero_item, quantidade, preco_unitario,
 fk_produto_id_produto, fk_carrinho_id_carrinho)
VALUES
(1, 1, 80.00, 2, 1),
(1, 2, 80.00, 2, 2),
(1, 1, 150.00, 3, 3);

INSERT INTO pedido
(id_pedidos, data, status, fk_usuario_id_usuario,
 fk_endereco_de_entrega_id_endereco, valor_frete)
OVERRIDING SYSTEM VALUE
VALUES
(1, CURRENT_TIMESTAMP, 'PAGO', 1, 1, 18.00),
(2, CURRENT_TIMESTAMP, 'PAGO', 2, 2, 20.00),
(3, CURRENT_TIMESTAMP, 'PAGO', 3, 3, 25.00);

INSERT INTO item_pedido
(numero_item, preco_unitario, subtotal, quantidade,
 fk_pedido_id_pedidos, fk_produto_id_produto)
VALUES
(1, 120.00, 120.00, 1, 1, 1),
(1, 80.00, 160.00, 2, 2, 2),
(1, 150.00, 150.00, 1, 3, 3);

INSERT INTO pagamento
(id_pagamento, data, valor, status, forma_pagamento,
 fk_pedido_id_pedidos, chave_idempotencia)
OVERRIDING SYSTEM VALUE
VALUES
(1, CURRENT_TIMESTAMP, 138.00, 'APROVADO', 'PIX', 1, 'AV2-PAG-001'),
(2, CURRENT_TIMESTAMP, 180.00, 'APROVADO', 'PIX', 2, 'AV2-PAG-002'),
(3, CURRENT_TIMESTAMP, 175.00, 'APROVADO', 'PIX', 3, 'AV2-PAG-003');

INSERT INTO historico_pedido
(id_historico, status, observacao, data, fk_pedido_id_pedidos)
OVERRIDING SYSTEM VALUE
VALUES
(1, 'PAGO', 'Pagamento academico confirmado', CURRENT_TIMESTAMP, 1),
(2, 'PAGO', 'Pagamento academico confirmado', CURRENT_TIMESTAMP, 2),
(3, 'PAGO', 'Pagamento academico confirmado', CURRENT_TIMESTAMP, 3);

INSERT INTO avaliacao
(id_avaliacao, nota, comentario, data_avaliacao,
 fk_usuario_id_usuario, fk_produto_id_produto)
OVERRIDING SYSTEM VALUE
VALUES
(1, 5, 'Excelente qualidade', CURRENT_TIMESTAMP, 1, 1),
(2, 4, 'Bom acabamento', CURRENT_TIMESTAMP, 2, 2),
(3, 5, 'Produto bem elaborado', CURRENT_TIMESTAMP, 3, 3);

INSERT INTO personalizacao
(id_personalizacao, fk_usuario_id_usuario, fk_produto_id_produto,
 cor, mensagem, prazo_adicional_dias, preco_adicional)
OVERRIDING SYSTEM VALUE
VALUES
(1, 1, 1, 'Azul', 'Consulta sobre acabamento', 2, 10.00),
(2, 2, 2, 'Verde', 'Consulta sobre bordado', 3, 15.00),
(3, 3, 3, 'Natural', 'Consulta sobre acabamento', 5, 20.00);

INSERT INTO recuperacao_senha
(id_recuperacao, fk_usuario_id_usuario, token_hash, expira_em)
OVERRIDING SYSTEM VALUE
VALUES
(1, 1, repeat('a', 64), CURRENT_TIMESTAMP + INTERVAL '1 hour'),
(2, 2, repeat('b', 64), CURRENT_TIMESTAMP + INTERVAL '1 hour'),
(3, 3, repeat('c', 64), CURRENT_TIMESTAMP + INTERVAL '1 hour');

INSERT INTO tentativa_login
(email, tentativas)
VALUES
('comprador1@example.com', 1),
('comprador2@example.com', 2),
('comprador3@example.com', 3);

INSERT INTO ticket
(id_ticket, fk_usuario_id_usuario, assunto)
OVERRIDING SYSTEM VALUE
VALUES
(1, 1, 'Informacoes sobre pedido'),
(2, 2, 'Informacoes sobre pagamento'),
(3, 3, 'Informacoes sobre entrega');

INSERT INTO ticket_mensagem
(id_mensagem, fk_ticket_id_ticket, autor, texto)
OVERRIDING SYSTEM VALUE
VALUES
(1, 1, 'COMPRADOR', 'Gostaria de consultar meu pedido.'),
(2, 2, 'COMPRADOR', 'Gostaria de consultar meu pagamento.'),
(3, 3, 'COMPRADOR', 'Gostaria de consultar minha entrega.');

INSERT INTO fila_evento_pedido
(id_evento, evento_id, tipo_evento, fk_pedido_id_pedidos, payload)
OVERRIDING SYSTEM VALUE
SELECT
    p.id_pedidos,
    'pedido.criado:' || p.id_pedidos,
    'pedido.criado',
    p.id_pedidos,
    jsonb_build_object(
        'versao', 1,
        'eventoId', 'pedido.criado:' || p.id_pedidos,
        'tipoEvento', 'pedido.criado',
        'pedidoId', p.id_pedidos,
        'usuarioId', p.fk_usuario_id_usuario,
        'statusPedido', 'AGUARDANDO_PAGAMENTO',
        'valorFrete', p.valor_frete,
        'valorTotal', SUM(i.subtotal) + p.valor_frete,
        'quantidadeItens', SUM(i.quantidade),
        'criadoEm', to_char(
            p.data,
            'YYYY-MM-DD"T"HH24:MI:SS.MS'
        ) || 'Z'
    )
FROM pedido p
JOIN item_pedido i
    ON i.fk_pedido_id_pedidos = p.id_pedidos
GROUP BY
    p.id_pedidos,
    p.fk_usuario_id_usuario,
    p.valor_frete,
    p.data;

INSERT INTO notificacao_pedido
(id_notificacao, evento_id, fk_pedido_id_pedidos,
 fk_usuario_id_usuario, destinatario_tipo,
 destinatario_email, assunto, mensagem)
OVERRIDING SYSTEM VALUE
VALUES
(1, 'pedido.criado:1', 1, 1, 'COMPRADOR',
 'comprador1@example.com', 'Origem - Pedido #1 recebido',
 'Recebemos seu pedido #1 (1 item). Status atual: PAGO. Frete: R$ 18,00. Total: R$ 138,00.'),
(2, 'pedido.criado:2', 2, 2, 'COMPRADOR',
 'comprador2@example.com', 'Origem - Pedido #2 recebido',
 'Recebemos seu pedido #2 (2 itens). Status atual: PAGO. Frete: R$ 20,00. Total: R$ 180,00.'),
(3, 'pedido.criado:3', 3, 3, 'COMPRADOR',
 'comprador3@example.com', 'Origem - Pedido #3 recebido',
 'Recebemos seu pedido #3 (1 item). Status atual: PAGO. Frete: R$ 25,00. Total: R$ 175,00.'),
(4, 'pedido.criado:1', 1, 4, 'ARTESAO',
 'artesao1@example.com', 'Origem - Novo pedido #1',
 'Um novo pedido contendo Vaso artesanal foi registrado. Status atual: PAGO.'),
(5, 'pedido.criado:2', 2, 5, 'ARTESAO',
 'artesao2@example.com', 'Origem - Novo pedido #2',
 'Um novo pedido contendo Bolsa artesanal foi registrado. Status atual: PAGO.'),
(6, 'pedido.criado:3', 3, 6, 'ARTESAO',
 'artesao3@example.com', 'Origem - Novo pedido #3',
 'Um novo pedido contendo Escultura artesanal foi registrado. Status atual: PAGO.');

INSERT INTO tokens_revogados
(token_hash, expira_em)
VALUES
(repeat('d', 64), EXTRACT(EPOCH FROM CURRENT_TIMESTAMP + INTERVAL '1 day')::BIGINT),
(repeat('e', 64), EXTRACT(EPOCH FROM CURRENT_TIMESTAMP + INTERVAL '1 day')::BIGINT),
(repeat('f', 64), EXTRACT(EPOCH FROM CURRENT_TIMESTAMP + INTERVAL '1 day')::BIGINT);

INSERT INTO sessoes_invalidadas_usuario
(usuario_id, invalidado_ate, versao_sessao)
VALUES
('1', EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)::BIGINT, 2),
('2', EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)::BIGINT, 2),
('3', EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)::BIGINT, 3);

DO $$
DECLARE
    r RECORD;
    v_max BIGINT;
    v_seq TEXT;
BEGIN
    FOR r IN
        SELECT table_schema, table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND is_identity = 'YES'
    LOOP
        v_seq := pg_get_serial_sequence(
            format('%I.%I', r.table_schema, r.table_name),
            r.column_name
        );

        EXECUTE format(
            'SELECT MAX(%I) FROM %I.%I',
            r.column_name, r.table_schema, r.table_name
        ) INTO v_max;

        IF v_seq IS NOT NULL AND v_max IS NOT NULL THEN
            PERFORM setval(v_seq::regclass, v_max, TRUE);
        END IF;
    END LOOP;
END;
$$;

UPDATE estoque
SET quantidade_disponivel = CASE fk_produto_id_produto
    WHEN 1 THEN 0
    WHEN 2 THEN 8
    WHEN 3 THEN 4
END
WHERE fk_produto_id_produto IN (1, 2, 3);

UPDATE fila_evento_pedido
SET status = 'CONCLUIDO',
    tentativas = 1,
    processado_em = CURRENT_TIMESTAMP,
    atualizado_em = CURRENT_TIMESTAMP,
    resultado_resumo = 'Processamento academico simulado'
WHERE evento_id IN (
    'pedido.criado:1',
    'pedido.criado:2',
    'pedido.criado:3'
);

COMMIT;
