\set ON_ERROR_STOP on
DO $$
BEGIN
  ASSERT (SELECT count(*) = 1 FROM usuario WHERE id_usuario=900001 AND email='fixture-card52@example.invalid'), 'usuário alterado';
  ASSERT (SELECT count(*) = 1 FROM usuario u JOIN loja l ON l.fk_usuario_id_usuario=u.id_usuario WHERE u.id_usuario=900001 AND l.id_loja=900001), 'relacionamento alterado';
  ASSERT (SELECT count(*) = 1 FROM pedido WHERE id_pedidos=900001 AND fk_usuario_id_usuario=900001 AND fk_endereco_de_entrega_id_endereco=900001), 'pedido alterado';
  ASSERT (SELECT count(*) = 1 FROM tokens_revogados WHERE token_hash=repeat('a',64) AND expira_em=2000000000), 'token alterado';
  ASSERT (SELECT count(*) = 1 FROM sessoes_invalidadas_usuario WHERE usuario_id='900001' AND versao_sessao=2 AND invalidado_ate=1700000000), 'sessão alterada';
  ASSERT to_regclass('public.tentativa_login') IS NOT NULL, 'tentativa_login ausente';
  ASSERT to_regclass('public.fila_evento_pedido') IS NOT NULL, 'fila ausente';
  ASSERT to_regclass('public.notificacao_pedido') IS NOT NULL, 'notificação ausente';
  ASSERT NOT EXISTS (SELECT FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated), 'constraints inválidas';
  ASSERT (SELECT count(*)=10 FROM pg_constraint WHERE conname IN
    ('ck_usuario_tipo','ck_produto_modalidade','ck_produto_status_validacao','ck_produto_peso','ck_produto_prazo_producao','ck_produto_capacidade_producao','ck_produto_coerencia_peca_unica','ck_pedido_valor_frete','ck_personalizacao_prazo','ck_personalizacao_preco')), 'checks ausentes';
  RAISE NOTICE 'PASS fixtures, sessão, token, relacionamentos, fila e checks preservados';
END $$;
SELECT contype, count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace GROUP BY contype ORDER BY contype;
SELECT tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname='public' AND indexname IN ('uq_pagamento_chave_idempotencia','idx_avaliacao_fila_moderacao_data','idx_produto_pendente_validacao') ORDER BY indexname;
BEGIN;
INSERT INTO fila_evento_pedido (evento_id,tipo_evento,fk_pedido_id_pedidos,payload)
VALUES ('fixture-evento-card52','PEDIDO_CRIADO',900001,'{}');
INSERT INTO notificacao_pedido (evento_id,fk_pedido_id_pedidos,fk_usuario_id_usuario,destinatario_tipo,destinatario_email,assunto)
VALUES ('fixture-evento-card52',900001,900001,'COMPRADOR','fixture-card52@example.invalid','Fixture');
DO $$
BEGIN
  ASSERT (SELECT count(*)=1 FROM fila_evento_pedido f JOIN notificacao_pedido n USING(evento_id) JOIN pedido p ON p.id_pedidos=n.fk_pedido_id_pedidos WHERE f.evento_id='fixture-evento-card52' AND p.id_pedidos=900001), 'JOIN fila';
  BEGIN
    INSERT INTO fila_evento_pedido (evento_id,tipo_evento,fk_pedido_id_pedidos,payload)
    VALUES ('fixture-evento-card52','PEDIDO_CRIADO',900001,'{}');
    RAISE EXCEPTION 'duplicidade de evento aceita';
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'PASS evento duplicado: %', SQLSTATE;
  END;
  BEGIN
    INSERT INTO notificacao_pedido (evento_id,fk_pedido_id_pedidos,fk_usuario_id_usuario,destinatario_tipo,destinatario_email,assunto)
    VALUES ('fixture-invalido',900001,-2147483648,'COMPRADOR','fixture-card52@example.invalid','Fixture');
    RAISE EXCEPTION 'FK de notificação aceita';
  EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS FK notificação: %', SQLSTATE;
  END;
  RAISE NOTICE 'PASS criação e JOIN de evento/notificação';
END $$;
ROLLBACK;
