-- Massa representativa para análise de índices (Card #50)
-- Dados sintéticos de benchmark. Não executar em produção.
-- Faixas de id altas para não colidir com o seed real. Termina com ANALYZE.
SET synchronous_commit = off;
SET client_min_messages = warning;
SELECT setseed(0.42);

-- Categorias complementares (idempotente; seed real tem 1001..1003)
INSERT INTO categoria (id_categoria, nome, descricao)
SELECT g, 'Categoria ' || g, 'Categoria sintética ' || g
FROM generate_series(4, 30) g
ON CONFLICT (id_categoria) DO NOTHING;

-- Usuários: 5 admins, 8000 artesãos, 21995 compradores (ids 100001..130000)
INSERT INTO usuario (id_usuario, nome, email, senha, telefone, usuario_tipo)
SELECT 100000 + g,
       'Usuário ' || g,
       'user' || g || '@perf.test',
       'hash-ficticio',
       '8199' || lpad(g::text, 7, '0'),
       CASE WHEN g <= 5 THEN 'ADMINISTRADOR'
            WHEN g <= 8005 THEN 'ARTESAO'
            ELSE 'COMPRADOR' END
FROM generate_series(1, 30000) g;

-- Uma loja por artesão (ids 100001..108000, usuários 100006..108005)
INSERT INTO loja (id_loja, nome, descricao, fk_usuario_id_usuario, regiao, tecnicas)
SELECT 100000 + g,
       'Ateliê ' || g,
       'Loja sintética ' || g,
       100005 + g,
       (ARRAY['Recife','Olinda','Caruaru','Garanhuns','Petrolina','Goiana','Igarassu','Bezerros'])[1 + floor(random()*8)::int],
       '["Cerâmica","Bordado"]'::jsonb
FROM generate_series(1, 8000) g;

-- Produtos: 40 mil (ids 200001..240000)
INSERT INTO produto (
  id_produto, nome, descricao, tecnica, preco, origem,
  modalidade_producao, peca_unica, fk_loja_id_loja, fk_categoria_id_categoria,
  pausado, excluido, status_validacao, selo_ativo, peso, enviado_em,
  prazo_producao_dias, capacidade_producao
)
SELECT 200000 + g,
       'Peça Artesanal ' || g,
       'Descrição da peça ' || g,
       (ARRAY['Cerâmica','Bordado','Macramê','Madeira','Palha','Tecelagem','Cestaria','Escultura'])[1 + floor(random()*8)::int],
       round((15 + random()*1985)::numeric, 2),
       (ARRAY['Recife','Olinda','Caruaru','Garanhuns','Petrolina','Goiana','Igarassu','Bezerros'])[1 + floor(random()*8)::int],
       m.modalidade,
       (m.modalidade = 'PECA_UNICA'),
       100001 + (g % 8000),
       cats.ids[1 + (g % 30)],
       (random() < 0.06),
       (random() < 0.05),
       CASE WHEN random() < 0.75 THEN 'APROVADA'
            WHEN random() < 0.60 THEN 'PENDENTE'
            ELSE 'REPROVADA' END,
       (random() < 0.20),
       round((random()*5000)::numeric, 2),
       now() - (random()*interval '400 days'),
       floor(random()*30)::int,
       floor(random()*100)::int
FROM generate_series(1, 40000) g
CROSS JOIN LATERAL (
  SELECT (ARRAY['PECA_UNICA','PRONTA_ENTREGA','SOB_ENCOMENDA'])[1 + floor(random()*3)::int] AS modalidade
) m
CROSS JOIN (SELECT array_agg(id_categoria ORDER BY id_categoria) AS ids FROM categoria) cats;

-- Estoque 1:1 com produto
INSERT INTO estoque (id_estoque, quantidade_disponivel, ponto_reposicao, fk_produto_id_produto)
SELECT p.id_produto,
       CASE WHEN p.peca_unica THEN (random() < 0.7)::int ELSE floor(random()*60)::int END,
       floor(random()*5)::int,
       p.id_produto
FROM produto p
WHERE p.id_produto >= 200000;

-- Imagens: 1 a 3 por produto
INSERT INTO imagem (url, fk_produto_id_produto)
SELECT 'https://perf.test/img/' || p.id_produto || '-' || s || '.jpg', p.id_produto
FROM produto p
CROSS JOIN generate_series(1, 3) s
WHERE p.id_produto >= 200000 AND s <= 1 + (p.id_produto % 3);

-- Endereços (ids 100001..130000)
INSERT INTO endereco_de_entrega (id_endereco, logradouro, bairro, cidade, cpf)
SELECT 100000 + g,
       'Rua ' || g,
       'Bairro ' || (g % 50),
       (ARRAY['Recife','Olinda','Caruaru','Garanhuns','Petrolina','Goiana','Igarassu','Bezerros'])[1 + floor(random()*8)::int],
       lpad((10000000000 + g)::text, 11, '0')
FROM generate_series(1, 30000) g;

-- Pedidos: 90 mil (ids 100001..190000)
INSERT INTO pedido (id_pedidos, data, status, fk_usuario_id_usuario, fk_endereco_de_entrega_id_endereco, valor_frete)
SELECT 100000 + g,
       now() - (random()*interval '730 days'),
       (ARRAY['AGUARDANDO_PAGAMENTO','PAGO','EM_PRODUCAO','PRONTO','ENVIADO','ENTREGUE','CANCELADO'])[1 + floor(random()*7)::int],
       108006 + (g % 21995),
       100001 + (g % 30000),
       round((random()*40)::numeric, 2)
FROM generate_series(1, 90000) g;

-- Itens de pedido: 1 a 3 por pedido (~180 mil)
INSERT INTO item_pedido (numero_item, preco_unitario, subtotal, quantidade, fk_pedido_id_pedidos, fk_produto_id_produto)
SELECT q.rn, pr.preco, pr.preco * q.quantidade, q.quantidade, q.pedido_id, q.produto_id
FROM (
  SELECT pe.id_pedidos AS pedido_id,
         200001 + ((pe.id_pedidos * 7 + s) % 40000) AS produto_id,
         1 + ((pe.id_pedidos + s) % 3) AS quantidade,
         row_number() OVER (PARTITION BY pe.id_pedidos ORDER BY s) AS rn
  FROM pedido pe
  CROSS JOIN generate_series(1, 3) s
  WHERE pe.id_pedidos >= 100000 AND s <= 1 + (pe.id_pedidos % 3)
) q
JOIN produto pr ON pr.id_produto = q.produto_id;

-- Pagamentos (ids 100001..190000, chave única)
INSERT INTO pagamento (id_pagamento, data, valor, status, forma_pagamento, fk_pedido_id_pedidos, chave_idempotencia)
SELECT 100000 + g,
       now() - (random()*interval '730 days'),
       round((50 + random()*2000)::numeric, 2),
       CASE WHEN random() < 0.80 THEN 'APROVADO' ELSE 'RECUSADO' END,
       (ARRAY['CARTAO','PIX','BOLETO'])[1 + floor(random()*3)::int],
       100000 + g,
       'idem-' || g
FROM generate_series(1, 90000) g;

-- Avaliações: 140 mil (ids 200001..340000)
INSERT INTO avaliacao (id_avaliacao, nota, comentario, data_avaliacao, fk_usuario_id_usuario, fk_produto_id_produto, status, motivo, sinalizada_em)
SELECT 200000 + g,
       1 + floor(random()*5)::int,
       'Comentário ' || g,
       now() - (random()*interval '700 days'),
       108006 + (g % 21995),
       200001 + (g % 40000),
       st.status,
       CASE WHEN st.status = 'EM_MODERACAO' THEN 'SPAM' ELSE NULL END,
       CASE WHEN st.status = 'EM_MODERACAO' THEN now() ELSE NULL END
FROM generate_series(1, 140000) g
CROSS JOIN LATERAL (
  SELECT CASE WHEN random() < 0.85 THEN 'PUBLICADO'
              WHEN random() < 0.50 THEN 'EM_MODERACAO'
              ELSE 'REMOVIDO' END AS status
) st;

-- Carrinhos: 5 mil (ids 100001..105000) para compradores distintos
INSERT INTO carrinho (id_carrinho, status, data_criacao, fk_usuario_id_usuario)
SELECT 100000 + g,
       (ARRAY['ATIVO','FINALIZADO','ABANDONADO'])[1 + floor(random()*3)::int],
       now() - (random()*interval '200 days'),
       108006 + g
FROM generate_series(1, 5000) g;

-- Itens de carrinho: 1 a 3 por carrinho
INSERT INTO item_carrinho (numero_item, quantidade, preco_unitario, fk_produto_id_produto, fk_carrinho_id_carrinho)
SELECT q.rn, q.quantidade, pr.preco, q.produto_id, q.carrinho_id
FROM (
  SELECT c.id_carrinho AS carrinho_id,
         200001 + ((c.id_carrinho * 13 + s) % 40000) AS produto_id,
         1 + ((c.id_carrinho + s) % 2) AS quantidade,
         row_number() OVER (PARTITION BY c.id_carrinho ORDER BY s) AS rn
  FROM carrinho c
  CROSS JOIN generate_series(1, 3) s
  WHERE c.id_carrinho >= 100000 AND s <= 1 + (c.id_carrinho % 3)
) q
JOIN produto pr ON pr.id_produto = q.produto_id;

-- Histórico: 1 por pedido sintético
INSERT INTO historico_pedido (id_historico, status, observacao, data, fk_pedido_id_pedidos)
SELECT 200000 + row_number() OVER (), pe.status, 'Histórico sintético', pe.data, pe.id_pedidos
FROM pedido pe
WHERE pe.id_pedidos >= 100000;

-- Tickets (ids 200001..205000) e mensagens
INSERT INTO ticket (id_ticket, fk_usuario_id_usuario, assunto, status, prioridade, categoria, criado_em, atualizado_em)
SELECT 200000 + g,
       108006 + (g % 21995),
       'Assunto ' || g,
       (ARRAY['TRIAGEM_INTELIGENTE','EM_ATENDIMENTO','RESOLVIDO'])[1 + floor(random()*3)::int],
       (ARRAY['BAIXA','NORMAL','ALTA'])[1 + floor(random()*3)::int],
       'GERAL',
       now() - (random()*interval '200 days'),
       now()
FROM generate_series(1, 5000) g;

INSERT INTO ticket_mensagem (fk_ticket_id_ticket, autor, texto, categoria, criado_em)
SELECT t.id_ticket, 'USUARIO', 'Mensagem sintética', 'GERAL', t.criado_em
FROM ticket t
WHERE t.id_ticket >= 200000;

-- Personalizações
INSERT INTO personalizacao (fk_usuario_id_usuario, fk_produto_id_produto, mensagem, status, criado_em)
SELECT 108006 + (g % 21995),
       200001 + (g % 40000),
       'Personalização ' || g,
       (ARRAY['ENVIADA','EM_ANALISE','APROVADA'])[1 + floor(random()*3)::int],
       now() - (random()*interval '200 days')
FROM generate_series(1, 6000) g;

-- Recuperações de senha
INSERT INTO recuperacao_senha (fk_usuario_id_usuario, token_hash, expira_em, criado_em)
SELECT 108006 + (g % 21995),
       md5('tok' || g) || md5('tok2' || g),
       now() + interval '1 day',
       now() - (random()*interval '30 days')
FROM generate_series(1, 5000) g;

-- Tentativas de login
INSERT INTO tentativa_login (email, tentativas, atualizado_em)
SELECT 'login' || g || '@perf.test', floor(random()*5)::int, now()
FROM generate_series(1, 2000) g;

-- Avança sequências para futuros inserts
SELECT setval(pg_get_serial_sequence('usuario','id_usuario'), (SELECT max(id_usuario) FROM usuario));
SELECT setval(pg_get_serial_sequence('categoria','id_categoria'), (SELECT max(id_categoria) FROM categoria));
SELECT setval(pg_get_serial_sequence('loja','id_loja'), (SELECT max(id_loja) FROM loja));
SELECT setval(pg_get_serial_sequence('produto','id_produto'), (SELECT max(id_produto) FROM produto));
SELECT setval(pg_get_serial_sequence('estoque','id_estoque'), (SELECT max(id_estoque) FROM estoque));
SELECT setval(pg_get_serial_sequence('imagem','id_imagem'), (SELECT max(id_imagem) FROM imagem));
SELECT setval(pg_get_serial_sequence('endereco_de_entrega','id_endereco'), (SELECT max(id_endereco) FROM endereco_de_entrega));
SELECT setval(pg_get_serial_sequence('pedido','id_pedidos'), (SELECT max(id_pedidos) FROM pedido));
SELECT setval(pg_get_serial_sequence('pagamento','id_pagamento'), (SELECT max(id_pagamento) FROM pagamento));
SELECT setval(pg_get_serial_sequence('avaliacao','id_avaliacao'), (SELECT max(id_avaliacao) FROM avaliacao));
SELECT setval(pg_get_serial_sequence('carrinho','id_carrinho'), (SELECT max(id_carrinho) FROM carrinho));
SELECT setval(pg_get_serial_sequence('historico_pedido','id_historico'), (SELECT max(id_historico) FROM historico_pedido));
SELECT setval(pg_get_serial_sequence('ticket','id_ticket'), (SELECT max(id_ticket) FROM ticket));
SELECT setval(pg_get_serial_sequence('personalizacao','id_personalizacao'), (SELECT max(id_personalizacao) FROM personalizacao));
SELECT setval(pg_get_serial_sequence('recuperacao_senha','id_recuperacao'), (SELECT max(id_recuperacao) FROM recuperacao_senha));

-- Normaliza a distribuição das avaliações sintéticas para o cenário medido:
-- 122.454 PUBLICADO, 11.076 EM_MODERACAO e 6.470 REMOVIDO (140.000 no total).
-- Espera as 140.000 avaliações sintéticas (ids 200001..340000) criadas acima.
-- O md5 espalha os status pelo heap, evitando correlação artificial com o id.
WITH sorteio AS (
    SELECT id_avaliacao,
           row_number() OVER (ORDER BY md5(id_avaliacao::text)) AS posicao
    FROM avaliacao
    WHERE id_avaliacao >= 200001
)
UPDATE avaliacao a
SET status = CASE
        WHEN s.posicao <= 122454 THEN 'PUBLICADO'
        WHEN s.posicao <= 133530 THEN 'EM_MODERACAO'
        ELSE 'REMOVIDO'
    END,
    motivo = CASE
        WHEN s.posicao > 122454 AND s.posicao <= 133530 THEN 'SPAM'
        ELSE NULL
    END,
    sinalizada_em = CASE
        WHEN s.posicao > 122454 AND s.posicao <= 133530 THEN now()
        ELSE NULL
    END
FROM sorteio s
WHERE a.id_avaliacao = s.id_avaliacao;

ANALYZE;
