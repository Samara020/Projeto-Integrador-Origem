\set ON_ERROR_STOP on
CREATE TABLE tokens_revogados (token_hash VARCHAR(64) PRIMARY KEY, expira_em BIGINT NOT NULL);
CREATE TABLE sessoes_invalidadas_usuario (usuario_id VARCHAR(64) PRIMARY KEY, invalidado_ate BIGINT NOT NULL, versao_sessao INTEGER NOT NULL DEFAULT 1);
INSERT INTO usuario (id_usuario, nome, email, senha, usuario_tipo)
VALUES (900001, 'Fixture isolada', 'fixture-card52@example.invalid', 'hash-ficticio', 'COMPRADOR');
INSERT INTO loja (id_loja, nome, fk_usuario_id_usuario)
VALUES (900001, 'Loja fixture isolada', 900001);
INSERT INTO endereco_de_entrega (id_endereco, logradouro, bairro, cidade, cpf)
VALUES (900001, 'Rua fictícia', 'Bairro fictício', 'Cidade fictícia', '00000000000');
INSERT INTO pedido (id_pedidos, data, status, fk_usuario_id_usuario, fk_endereco_de_entrega_id_endereco)
VALUES (900001, '2026-01-01', 'PENDENTE', 900001, 900001);
INSERT INTO tokens_revogados VALUES (repeat('a', 64), 2000000000);
INSERT INTO sessoes_invalidadas_usuario VALUES ('900001', 1700000000, 2);
