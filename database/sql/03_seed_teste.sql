BEGIN;

DO $$
BEGIN
    IF current_database() NOT IN ('origem_teste', 'origem_dados_teste') THEN
        RAISE EXCEPTION 'Carga permitida somente em banco exclusivo de testes.';
    END IF;
END;
$$;

INSERT INTO categoria
    (id_categoria, nome, descricao)
VALUES
    (9001, 'Artesanato de teste', 'Categoria utilizada em testes automatizados.'),
    (9002, 'Têxtil de teste', 'Categoria fictícia para testes de diversidade.');

INSERT INTO usuario
    (id_usuario, nome, email, senha, telefone, usuario_tipo)
VALUES
    (9001, 'Comprador Teste', 'comprador.teste@example.com',
     '$2a$12$XZS04IjymcUs4910YRcqJONBL1mvLusxmyD5ZwtczpIzg.8WmEo2q',
     '81999990001', 'COMPRADOR'),
    (9002, 'Artesão Teste', 'artesao.teste@example.com',
     '$2a$12$XZS04IjymcUs4910YRcqJONBL1mvLusxmyD5ZwtczpIzg.8WmEo2q',
     '81999990002', 'ARTESAO'),
    (9003, 'Administrador Teste', 'administrador.teste@example.com',
     '$2a$12$XZS04IjymcUs4910YRcqJONBL1mvLusxmyD5ZwtczpIzg.8WmEo2q',
     '81999990003', 'ADMINISTRADOR');

INSERT INTO loja
    (id_loja, nome, descricao, fk_usuario_id_usuario, regiao)
VALUES
    (9001, 'Loja de Teste',
     'Loja fictícia para validar relacionamentos.',
     9002, 'Recife');

INSERT INTO produto
    (id_produto, nome, descricao, tecnica, preco, origem,
     modalidade_producao, peca_unica, fk_loja_id_loja,
     fk_categoria_id_categoria, status_validacao,
     selo_ativo, pausado, excluido, peso)
VALUES
    (9001, 'Peça de Teste',
     'Produto aprovado e disponível.',
     'Modelagem manual', 25.00, 'Recife',
     'PRONTA_ENTREGA', FALSE, 9001, 9001,
     'APROVADA', TRUE, FALSE, FALSE, 0.50),

    (9002, 'Produto sem Estoque',
     'Produto aprovado sem unidades disponíveis.',
     'Modelagem manual', 35.00, 'Caruaru',
     'PRONTA_ENTREGA', FALSE, 9001, 9001,
     'APROVADA', TRUE, FALSE, FALSE, 0.70),

    (9003, 'Peça Única de Teste',
     'Produto exclusivo com estoque limitado.',
     'Escultura manual', 120.00, 'Agreste',
     'PECA_UNICA', TRUE, 9001, 9001,
     'APROVADA', TRUE, FALSE, FALSE, 1.20),

    (9004, 'Produto Pendente',
     'Produto aguardando validação.',
     'Bordado', 45.00, 'Recife',
     'PRONTA_ENTREGA', FALSE, 9001, 9002,
     'PENDENTE', FALSE, FALSE, FALSE, 0.30),

    (9005, 'Produto Reprovado',
     'Produto reprovado pela curadoria.',
     'Bordado', 55.00, 'Sertão',
     'PRONTA_ENTREGA', FALSE, 9001, 9002,
     'REPROVADA', FALSE, FALSE, FALSE, 0.40);

INSERT INTO estoque
    (id_estoque, quantidade_disponivel, ponto_reposicao,
     fk_produto_id_produto)
VALUES
    (9001, 5, 1, 9001),
    (9002, 0, 1, 9002),
    (9003, 1, 0, 9003),
    (9004, 3, 1, 9004),
    (9005, 3, 1, 9005);

INSERT INTO imagem
    (id_imagem, url, fk_produto_id_produto)
VALUES
    (9001, 'https://example.com/imagem-teste.jpg', 9001),
    (9002, 'https://example.com/produto-sem-estoque.jpg', 9002),
    (9003, 'https://example.com/peca-unica.jpg', 9003),
    (9004, 'https://example.com/produto-pendente.jpg', 9004),
    (9005, 'https://example.com/produto-reprovado.jpg', 9005);

INSERT INTO endereco_de_entrega
    (id_endereco, logradouro, bairro, cidade, cpf)
VALUES
    (9001, 'Rua de Teste, 100', 'Boa Viagem',
     'Recife', '12345678901');

INSERT INTO carrinho
    (id_carrinho, status, data_criacao, fk_usuario_id_usuario)
VALUES
    (9001, 'ATIVO', CURRENT_TIMESTAMP, 9001);

INSERT INTO item_carrinho
    (numero_item, quantidade, preco_unitario,
     fk_produto_id_produto, fk_carrinho_id_carrinho)
VALUES
    (1, 2, 25.00, 9001, 9001);

INSERT INTO pedido
    (id_pedidos, data, status, fk_usuario_id_usuario,
     fk_endereco_de_entrega_id_endereco, valor_frete)
VALUES
    (9001, CURRENT_TIMESTAMP, 'AGUARDANDO_PAGAMENTO',
     9001, 9001, 0.00);

INSERT INTO item_pedido
    (numero_item, preco_unitario, subtotal, quantidade,
     fk_pedido_id_pedidos, fk_produto_id_produto)
VALUES
    (1, 25.00, 50.00, 2, 9001, 9001);

INSERT INTO pagamento
    (id_pagamento, data, valor, status, forma_pagamento,
     fk_pedido_id_pedidos)
VALUES
    (9001, CURRENT_TIMESTAMP, 50.00, 'PENDENTE',
     'PIX', 9001);

INSERT INTO historico_pedido
    (id_historico, status, observacao, data,
     fk_pedido_id_pedidos)
VALUES
    (9001, 'AGUARDANDO_PAGAMENTO',
     'Registro fictício para teste.',
     CURRENT_TIMESTAMP, 9001);

INSERT INTO avaliacao
    (id_avaliacao, nota, comentario, data_avaliacao,
     fk_usuario_id_usuario, fk_produto_id_produto)
VALUES
    (9001, 5, 'Avaliação fictícia para teste.',
     CURRENT_TIMESTAMP, 9001, 9001);

DO $$
DECLARE
    registro RECORD;
    sequencia TEXT;
    proximo_id BIGINT;
BEGIN
    FOR registro IN
        SELECT *
        FROM (
            VALUES
                ('categoria', 'id_categoria'),
                ('usuario', 'id_usuario'),
                ('loja', 'id_loja'),
                ('produto', 'id_produto'),
                ('estoque', 'id_estoque'),
                ('imagem', 'id_imagem'),
                ('endereco_de_entrega', 'id_endereco'),
                ('carrinho', 'id_carrinho'),
                ('pedido', 'id_pedidos'),
                ('pagamento', 'id_pagamento'),
                ('historico_pedido', 'id_historico'),
                ('avaliacao', 'id_avaliacao')
        ) AS entidades(tabela, coluna)
    LOOP
        sequencia := pg_get_serial_sequence(
            format('public.%I', registro.tabela),
            registro.coluna
        );

        EXECUTE format(
            'SELECT COALESCE(MAX(%I), 0) + 1 FROM public.%I',
            registro.coluna,
            registro.tabela
        ) INTO proximo_id;

        IF sequencia IS NOT NULL THEN
            EXECUTE format(
                'ALTER SEQUENCE %s RESTART WITH %s',
                sequencia,
                proximo_id
            );
        END IF;
    END LOOP;
END;
$$;

COMMIT;