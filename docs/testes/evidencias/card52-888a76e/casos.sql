\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE u integer; l integer; resultado integer;
BEGIN
  INSERT INTO usuario(nome,email,senha,usuario_tipo) VALUES ('Caso teste','caso-card52@example.invalid','hash','COMPRADOR') RETURNING id_usuario INTO u;
  INSERT INTO loja(nome,fk_usuario_id_usuario) VALUES ('Loja teste',u) RETURNING id_loja INTO l;
  SELECT count(*) INTO resultado FROM usuario JOIN loja ON loja.fk_usuario_id_usuario=usuario.id_usuario WHERE usuario.id_usuario=u AND loja.id_loja=l;
  ASSERT resultado=1, 'JOIN';
  RAISE NOTICE 'PASS inserção válida e JOIN';
  BEGIN
    INSERT INTO usuario(nome,email,senha,usuario_tipo) VALUES ('Duplicado','caso-card52@example.invalid','hash','COMPRADOR');
    RAISE EXCEPTION 'UNIQUE não rejeitou';
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'PASS duplicidade SQLSTATE %', SQLSTATE;
  END;
  BEGIN
    INSERT INTO loja(nome,fk_usuario_id_usuario) VALUES ('Inexistente',-2147483648);
    RAISE EXCEPTION 'FK não rejeitou';
  EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS FK SQLSTATE %', SQLSTATE;
  END;
  BEGIN
    UPDATE usuario SET nome=NULL WHERE id_usuario=u;
    RAISE EXCEPTION 'NOT NULL não rejeitou';
  EXCEPTION WHEN not_null_violation THEN RAISE NOTICE 'PASS NOT NULL SQLSTATE %', SQLSTATE;
  END;
  BEGIN
    UPDATE usuario SET usuario_tipo='INVALIDO' WHERE id_usuario=u;
    RAISE EXCEPTION 'CHECK não rejeitou';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'PASS CHECK SQLSTATE %', SQLSTATE;
  END;
  BEGIN
    DELETE FROM usuario WHERE id_usuario=u;
    RAISE EXCEPTION 'FK DELETE não rejeitou';
  EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS DELETE NO ACTION SQLSTATE %', SQLSTATE;
  END;
  BEGIN
    UPDATE usuario SET id_usuario=-2147483648 WHERE id_usuario=u;
    RAISE EXCEPTION 'FK UPDATE não rejeitou';
  EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS UPDATE NO ACTION SQLSTATE %', SQLSTATE;
  END;
  UPDATE loja SET nome='Loja atualizada' WHERE id_loja=l;
  ASSERT (SELECT nome='Loja atualizada' FROM loja WHERE id_loja=l), 'UPDATE';
  DELETE FROM loja WHERE id_loja=l;
  DELETE FROM usuario WHERE id_usuario=u;
  ASSERT NOT EXISTS(SELECT 1 FROM loja WHERE id_loja=l), 'DELETE';
  RAISE NOTICE 'PASS UPDATE e DELETE consistentes';
END $$;
INSERT INTO usuario(nome,email,senha,usuario_tipo) VALUES ('Rollback teste','caso-card52@example.invalid','hash','COMPRADOR');
ROLLBACK;
DO $$ BEGIN
  ASSERT NOT EXISTS(SELECT 1 FROM usuario WHERE email='caso-card52@example.invalid'), 'ROLLBACK';
  RAISE NOTICE 'PASS rollback';
END $$;
