# Índices e restrições — Origem

Fonte: catálogo físico do PostgreSQL 17.11.
Data do levantamento: 04/12/2026.

## 1. Inventário

| Elemento | Quantidade |
|---|---:|
| Restrições declaradas | 80 |
| Índices físicos | 55 |
| Índices de chave primária | 21 |
| Índices únicos sem PK | 7 |
| Índices não únicos | 27 |
| Índices parciais | 5 |

Os índices parciais integram o total de índices físicos.

## 2. Restrições por tabela

### avaliacao

| Restrição | Tipo | Definição |
|---|---|---|
| ck_avaliacao_nota | CHECK | CHECK (((nota >= 1) AND (nota <= 5))) |
| fk_avaliacao_produto | FOREIGN KEY | FOREIGN KEY (fk_produto_id_produto) REFERENCES produto(id_produto) |
| fk_avaliacao_usuario | FOREIGN KEY | FOREIGN KEY (fk_usuario_id_usuario) REFERENCES usuario(id_usuario) |
| pk_avaliacao | PRIMARY KEY | PRIMARY KEY (id_avaliacao) |

### carrinho

| Restrição | Tipo | Definição |
|---|---|---|
| fk_carrinho_usuario | FOREIGN KEY | FOREIGN KEY (fk_usuario_id_usuario) REFERENCES usuario(id_usuario) |
| pk_carrinho | PRIMARY KEY | PRIMARY KEY (id_carrinho) |
| uq_carrinho_usuario | UNIQUE | UNIQUE (fk_usuario_id_usuario) |

### categoria

| Restrição | Tipo | Definição |
|---|---|---|
| pk_categoria | PRIMARY KEY | PRIMARY KEY (id_categoria) |

### endereco_de_entrega

| Restrição | Tipo | Definição |
|---|---|---|
| endereco_de_entrega_cpf_check | CHECK | CHECK ((cpf ~ '^[0-9]{11}$'::text)) |
| pk_endereco_de_entrega | PRIMARY KEY | PRIMARY KEY (id_endereco) |

### estoque

| Restrição | Tipo | Definição |
|---|---|---|
| ck_estoque_quantidade | CHECK | CHECK ((quantidade_disponivel >= 0)) |
| ck_estoque_reposicao | CHECK | CHECK ((ponto_reposicao >= 0)) |
| fk_estoque_produto | FOREIGN KEY | FOREIGN KEY (fk_produto_id_produto) REFERENCES produto(id_produto) |
| pk_estoque | PRIMARY KEY | PRIMARY KEY (id_estoque) |
| uq_estoque_produto | UNIQUE | UNIQUE (fk_produto_id_produto) |

### fila_evento_pedido

| Restrição | Tipo | Definição |
|---|---|---|
| ck_fila_evento_pedido_max_tentativas | CHECK | CHECK ((max_tentativas >= 1)) |
| ck_fila_evento_pedido_status | CHECK | CHECK (((status)::text = ANY ((ARRAY['PENDENTE'::character varying, 'PROCESSANDO'::character varying, 'CONCLUIDO'::character varying, 'FALHOU'::character varying])::text[]))) |
| ck_fila_evento_pedido_tentativas | CHECK | CHECK ((tentativas >= 0)) |
| ck_fila_evento_pedido_versao | CHECK | CHECK ((versao_payload >= 1)) |
| fk_fila_evento_pedido_pedido | FOREIGN KEY | FOREIGN KEY (fk_pedido_id_pedidos) REFERENCES pedido(id_pedidos) |
| pk_fila_evento_pedido | PRIMARY KEY | PRIMARY KEY (id_evento) |
| uq_fila_evento_pedido_evento_id | UNIQUE | UNIQUE (evento_id) |

### historico_pedido

| Restrição | Tipo | Definição |
|---|---|---|
| fk_historico_pedido | FOREIGN KEY | FOREIGN KEY (fk_pedido_id_pedidos) REFERENCES pedido(id_pedidos) |
| pk_historico_pedido | PRIMARY KEY | PRIMARY KEY (id_historico) |

### imagem

| Restrição | Tipo | Definição |
|---|---|---|
| fk_imagem_produto | FOREIGN KEY | FOREIGN KEY (fk_produto_id_produto) REFERENCES produto(id_produto) |
| pk_imagem | PRIMARY KEY | PRIMARY KEY (id_imagem) |

### item_carrinho

| Restrição | Tipo | Definição |
|---|---|---|
| ck_item_carrinho_preco | CHECK | CHECK ((preco_unitario >= (0)::numeric)) |
| ck_item_carrinho_quantidade | CHECK | CHECK ((quantidade > 0)) |
| fk_item_carrinho_carrinho | FOREIGN KEY | FOREIGN KEY (fk_carrinho_id_carrinho) REFERENCES carrinho(id_carrinho) |
| fk_item_carrinho_produto | FOREIGN KEY | FOREIGN KEY (fk_produto_id_produto) REFERENCES produto(id_produto) |
| pk_item_carrinho | PRIMARY KEY | PRIMARY KEY (fk_carrinho_id_carrinho, numero_item) |

### item_pedido

| Restrição | Tipo | Definição |
|---|---|---|
| ck_item_pedido_preco | CHECK | CHECK ((preco_unitario >= (0)::numeric)) |
| ck_item_pedido_quantidade | CHECK | CHECK ((quantidade > 0)) |
| ck_item_pedido_subtotal | CHECK | CHECK ((subtotal = (preco_unitario * (quantidade)::numeric))) |
| fk_item_pedido_pedido | FOREIGN KEY | FOREIGN KEY (fk_pedido_id_pedidos) REFERENCES pedido(id_pedidos) |
| fk_item_pedido_produto | FOREIGN KEY | FOREIGN KEY (fk_produto_id_produto) REFERENCES produto(id_produto) |
| pk_item_pedido | PRIMARY KEY | PRIMARY KEY (fk_pedido_id_pedidos, numero_item) |

### loja

| Restrição | Tipo | Definição |
|---|---|---|
| fk_loja_usuario | FOREIGN KEY | FOREIGN KEY (fk_usuario_id_usuario) REFERENCES usuario(id_usuario) |
| pk_loja | PRIMARY KEY | PRIMARY KEY (id_loja) |

### notificacao_pedido

| Restrição | Tipo | Definição |
|---|---|---|
| ck_notificacao_pedido_canal | CHECK | CHECK (((canal)::text = 'IN_APP'::text)) |
| ck_notificacao_pedido_destinatario_tipo | CHECK | CHECK (((destinatario_tipo)::text = ANY ((ARRAY['COMPRADOR'::character varying, 'ARTESAO'::character varying])::text[]))) |
| ck_notificacao_pedido_status | CHECK | CHECK (((status)::text = 'DISPONIVEL'::text)) |
| fk_notificacao_pedido_pedido | FOREIGN KEY | FOREIGN KEY (fk_pedido_id_pedidos) REFERENCES pedido(id_pedidos) |
| fk_notificacao_pedido_usuario | FOREIGN KEY | FOREIGN KEY (fk_usuario_id_usuario) REFERENCES usuario(id_usuario) |
| pk_notificacao_pedido | PRIMARY KEY | PRIMARY KEY (id_notificacao) |
| uq_notificacao_pedido_evento_destinatario | UNIQUE | UNIQUE (evento_id, destinatario_tipo, destinatario_email) |

### pagamento

| Restrição | Tipo | Definição |
|---|---|---|
| ck_pagamento_valor | CHECK | CHECK ((valor >= (0)::numeric)) |
| fk_pagamento_pedido | FOREIGN KEY | FOREIGN KEY (fk_pedido_id_pedidos) REFERENCES pedido(id_pedidos) |
| pk_pagamento | PRIMARY KEY | PRIMARY KEY (id_pagamento) |

### pedido

| Restrição | Tipo | Definição |
|---|---|---|
| ck_pedido_valor_frete | CHECK | CHECK ((valor_frete >= (0)::numeric)) |
| fk_pedido_endereco | FOREIGN KEY | FOREIGN KEY (fk_endereco_de_entrega_id_endereco) REFERENCES endereco_de_entrega(id_endereco) |
| fk_pedido_usuario | FOREIGN KEY | FOREIGN KEY (fk_usuario_id_usuario) REFERENCES usuario(id_usuario) |
| pk_pedido | PRIMARY KEY | PRIMARY KEY (id_pedidos) |

### personalizacao

| Restrição | Tipo | Definição |
|---|---|---|
| ck_personalizacao_prazo | CHECK | CHECK ((prazo_adicional_dias >= 0)) |
| ck_personalizacao_preco | CHECK | CHECK ((preco_adicional >= (0)::numeric)) |
| fk_personalizacao_produto | FOREIGN KEY | FOREIGN KEY (fk_produto_id_produto) REFERENCES produto(id_produto) |
| fk_personalizacao_usuario | FOREIGN KEY | FOREIGN KEY (fk_usuario_id_usuario) REFERENCES usuario(id_usuario) |
| pk_personalizacao | PRIMARY KEY | PRIMARY KEY (id_personalizacao) |

### produto

| Restrição | Tipo | Definição |
|---|---|---|
| ck_produto_capacidade_producao | CHECK | CHECK ((capacidade_producao >= 0)) |
| ck_produto_coerencia_peca_unica | CHECK | CHECK ((peca_unica = ((modalidade_producao)::text = 'PECA_UNICA'::text))) |
| ck_produto_modalidade | CHECK | CHECK (((modalidade_producao)::text = ANY ((ARRAY['PECA_UNICA'::character varying, 'PRONTA_ENTREGA'::character varying, 'SOB_ENCOMENDA'::character varying])::text[]))) |
| ck_produto_peso | CHECK | CHECK ((peso >= (0)::numeric)) |
| ck_produto_prazo_producao | CHECK | CHECK ((prazo_producao_dias >= 0)) |
| ck_produto_preco | CHECK | CHECK ((preco >= (0)::numeric)) |
| ck_produto_status_validacao | CHECK | CHECK (((status_validacao)::text = ANY ((ARRAY['PENDENTE'::character varying, 'APROVADA'::character varying, 'REPROVADA'::character varying])::text[]))) |
| fk_produto_categoria | FOREIGN KEY | FOREIGN KEY (fk_categoria_id_categoria) REFERENCES categoria(id_categoria) |
| fk_produto_loja | FOREIGN KEY | FOREIGN KEY (fk_loja_id_loja) REFERENCES loja(id_loja) |
| produto_decidido_por_id_fkey | FOREIGN KEY | FOREIGN KEY (decidido_por_id) REFERENCES usuario(id_usuario) |
| pk_produto | PRIMARY KEY | PRIMARY KEY (id_produto) |

### recuperacao_senha

| Restrição | Tipo | Definição |
|---|---|---|
| fk_recuperacao_usuario | FOREIGN KEY | FOREIGN KEY (fk_usuario_id_usuario) REFERENCES usuario(id_usuario) |
| pk_recuperacao_senha | PRIMARY KEY | PRIMARY KEY (id_recuperacao) |
| uq_recuperacao_token | UNIQUE | UNIQUE (token_hash) |

### tentativa_login

| Restrição | Tipo | Definição |
|---|---|---|
| tentativa_login_pkey | PRIMARY KEY | PRIMARY KEY (email) |

### ticket

| Restrição | Tipo | Definição |
|---|---|---|
| fk_ticket_usuario | FOREIGN KEY | FOREIGN KEY (fk_usuario_id_usuario) REFERENCES usuario(id_usuario) |
| pk_ticket | PRIMARY KEY | PRIMARY KEY (id_ticket) |

### ticket_mensagem

| Restrição | Tipo | Definição |
|---|---|---|
| fk_ticket_mensagem_ticket | FOREIGN KEY | FOREIGN KEY (fk_ticket_id_ticket) REFERENCES ticket(id_ticket) ON DELETE CASCADE |
| pk_ticket_mensagem | PRIMARY KEY | PRIMARY KEY (id_mensagem) |

### usuario

| Restrição | Tipo | Definição |
|---|---|---|
| ck_usuario_tipo | CHECK | CHECK (((usuario_tipo)::text = ANY ((ARRAY['COMPRADOR'::character varying, 'ARTESAO'::character varying, 'ADMINISTRADOR'::character varying])::text[]))) |
| pk_usuario | PRIMARY KEY | PRIMARY KEY (id_usuario) |
| uq_usuario_email | UNIQUE | UNIQUE (email) |

## 3. Índices físicos por tabela

### avaliacao

| Índice | Definição |
|---|---|
| idx_avaliacao_fila_moderacao_data | CREATE INDEX idx_avaliacao_fila_moderacao_data ON public.avaliacao USING btree (data_avaliacao DESC) WHERE ((motivo IS NOT NULL) OR ((status)::text = 'EM_MODERACAO'::text)) |
| idx_avaliacao_produto | CREATE INDEX idx_avaliacao_produto ON public.avaliacao USING btree (fk_produto_id_produto) |
| idx_avaliacao_usuario | CREATE INDEX idx_avaliacao_usuario ON public.avaliacao USING btree (fk_usuario_id_usuario) |
| pk_avaliacao | CREATE UNIQUE INDEX pk_avaliacao ON public.avaliacao USING btree (id_avaliacao) |

### carrinho

| Índice | Definição |
|---|---|
| pk_carrinho | CREATE UNIQUE INDEX pk_carrinho ON public.carrinho USING btree (id_carrinho) |
| uq_carrinho_usuario | CREATE UNIQUE INDEX uq_carrinho_usuario ON public.carrinho USING btree (fk_usuario_id_usuario) |

### categoria

| Índice | Definição |
|---|---|
| pk_categoria | CREATE UNIQUE INDEX pk_categoria ON public.categoria USING btree (id_categoria) |

### endereco_de_entrega

| Índice | Definição |
|---|---|
| pk_endereco_de_entrega | CREATE UNIQUE INDEX pk_endereco_de_entrega ON public.endereco_de_entrega USING btree (id_endereco) |

### estoque

| Índice | Definição |
|---|---|
| pk_estoque | CREATE UNIQUE INDEX pk_estoque ON public.estoque USING btree (id_estoque) |
| uq_estoque_produto | CREATE UNIQUE INDEX uq_estoque_produto ON public.estoque USING btree (fk_produto_id_produto) |

### fila_evento_pedido

| Índice | Definição |
|---|---|
| idx_fila_evento_pedido_lock | CREATE INDEX idx_fila_evento_pedido_lock ON public.fila_evento_pedido USING btree (status, lock_expira_em) WHERE ((status)::text = 'PROCESSANDO'::text) |
| idx_fila_evento_pedido_pedido | CREATE INDEX idx_fila_evento_pedido_pedido ON public.fila_evento_pedido USING btree (fk_pedido_id_pedidos) |
| idx_fila_evento_pedido_pendentes | CREATE INDEX idx_fila_evento_pedido_pendentes ON public.fila_evento_pedido USING btree (status, disponivel_em, id_evento) |
| pk_fila_evento_pedido | CREATE UNIQUE INDEX pk_fila_evento_pedido ON public.fila_evento_pedido USING btree (id_evento) |
| uq_fila_evento_pedido_evento_id | CREATE UNIQUE INDEX uq_fila_evento_pedido_evento_id ON public.fila_evento_pedido USING btree (evento_id) |

### historico_pedido

| Índice | Definição |
|---|---|
| idx_historico_pedido | CREATE INDEX idx_historico_pedido ON public.historico_pedido USING btree (fk_pedido_id_pedidos) |
| pk_historico_pedido | CREATE UNIQUE INDEX pk_historico_pedido ON public.historico_pedido USING btree (id_historico) |

### imagem

| Índice | Definição |
|---|---|
| idx_imagem_produto | CREATE INDEX idx_imagem_produto ON public.imagem USING btree (fk_produto_id_produto) |
| pk_imagem | CREATE UNIQUE INDEX pk_imagem ON public.imagem USING btree (id_imagem) |

### item_carrinho

| Índice | Definição |
|---|---|
| idx_item_carrinho_produto | CREATE INDEX idx_item_carrinho_produto ON public.item_carrinho USING btree (fk_produto_id_produto) |
| pk_item_carrinho | CREATE UNIQUE INDEX pk_item_carrinho ON public.item_carrinho USING btree (fk_carrinho_id_carrinho, numero_item) |

### item_pedido

| Índice | Definição |
|---|---|
| idx_item_pedido_produto | CREATE INDEX idx_item_pedido_produto ON public.item_pedido USING btree (fk_produto_id_produto) |
| pk_item_pedido | CREATE UNIQUE INDEX pk_item_pedido ON public.item_pedido USING btree (fk_pedido_id_pedidos, numero_item) |

### loja

| Índice | Definição |
|---|---|
| idx_loja_usuario | CREATE INDEX idx_loja_usuario ON public.loja USING btree (fk_usuario_id_usuario) |
| pk_loja | CREATE UNIQUE INDEX pk_loja ON public.loja USING btree (id_loja) |

### notificacao_pedido

| Índice | Definição |
|---|---|
| idx_notificacao_pedido_pedido | CREATE INDEX idx_notificacao_pedido_pedido ON public.notificacao_pedido USING btree (fk_pedido_id_pedidos) |
| idx_notificacao_pedido_usuario | CREATE INDEX idx_notificacao_pedido_usuario ON public.notificacao_pedido USING btree (fk_usuario_id_usuario, enviada_em DESC) |
| pk_notificacao_pedido | CREATE UNIQUE INDEX pk_notificacao_pedido ON public.notificacao_pedido USING btree (id_notificacao) |
| uq_notificacao_pedido_evento_destinatario | CREATE UNIQUE INDEX uq_notificacao_pedido_evento_destinatario ON public.notificacao_pedido USING btree (evento_id, destinatario_tipo, destinatario_email) |

### pagamento

| Índice | Definição |
|---|---|
| idx_pagamento_pedido | CREATE INDEX idx_pagamento_pedido ON public.pagamento USING btree (fk_pedido_id_pedidos) |
| pk_pagamento | CREATE UNIQUE INDEX pk_pagamento ON public.pagamento USING btree (id_pagamento) |
| uq_pagamento_chave_idempotencia | CREATE UNIQUE INDEX uq_pagamento_chave_idempotencia ON public.pagamento USING btree (chave_idempotencia) |

### pedido

| Índice | Definição |
|---|---|
| idx_pedido_endereco | CREATE INDEX idx_pedido_endereco ON public.pedido USING btree (fk_endereco_de_entrega_id_endereco) |
| idx_pedido_usuario | CREATE INDEX idx_pedido_usuario ON public.pedido USING btree (fk_usuario_id_usuario) |
| pk_pedido | CREATE UNIQUE INDEX pk_pedido ON public.pedido USING btree (id_pedidos) |

### personalizacao

| Índice | Definição |
|---|---|
| idx_personalizacao_produto | CREATE INDEX idx_personalizacao_produto ON public.personalizacao USING btree (fk_produto_id_produto) |
| idx_personalizacao_usuario | CREATE INDEX idx_personalizacao_usuario ON public.personalizacao USING btree (fk_usuario_id_usuario) |
| pk_personalizacao | CREATE UNIQUE INDEX pk_personalizacao ON public.personalizacao USING btree (id_personalizacao) |

### produto

| Índice | Definição |
|---|---|
| idx_produto_catalogo_preco | CREATE INDEX idx_produto_catalogo_preco ON public.produto USING btree (preco, id_produto DESC) WHERE ((NOT excluido) AND (NOT pausado) AND ((status_validacao)::text = 'APROVADA'::text)) |
| idx_produto_catalogo_tecnica | CREATE INDEX idx_produto_catalogo_tecnica ON public.produto USING btree (tecnica) WHERE ((NOT excluido) AND (NOT pausado) AND ((status_validacao)::text = 'APROVADA'::text)) |
| idx_produto_categoria | CREATE INDEX idx_produto_categoria ON public.produto USING btree (fk_categoria_id_categoria) |
| idx_produto_loja | CREATE INDEX idx_produto_loja ON public.produto USING btree (fk_loja_id_loja) |
| idx_produto_pendente_validacao | CREATE INDEX idx_produto_pendente_validacao ON public.produto USING btree (id_produto) WHERE (((status_validacao)::text = 'PENDENTE'::text) AND (NOT excluido)) |
| idx_produto_visibilidade | CREATE INDEX idx_produto_visibilidade ON public.produto USING btree (fk_loja_id_loja, excluido, pausado) |
| pk_produto | CREATE UNIQUE INDEX pk_produto ON public.produto USING btree (id_produto) |

### recuperacao_senha

| Índice | Definição |
|---|---|
| idx_recuperacao_usuario | CREATE INDEX idx_recuperacao_usuario ON public.recuperacao_senha USING btree (fk_usuario_id_usuario) |
| pk_recuperacao_senha | CREATE UNIQUE INDEX pk_recuperacao_senha ON public.recuperacao_senha USING btree (id_recuperacao) |
| uq_recuperacao_token | CREATE UNIQUE INDEX uq_recuperacao_token ON public.recuperacao_senha USING btree (token_hash) |

### tentativa_login

| Índice | Definição |
|---|---|
| tentativa_login_pkey | CREATE UNIQUE INDEX tentativa_login_pkey ON public.tentativa_login USING btree (email) |

### ticket

| Índice | Definição |
|---|---|
| idx_ticket_usuario | CREATE INDEX idx_ticket_usuario ON public.ticket USING btree (fk_usuario_id_usuario) |
| pk_ticket | CREATE UNIQUE INDEX pk_ticket ON public.ticket USING btree (id_ticket) |

### ticket_mensagem

| Índice | Definição |
|---|---|
| idx_ticket_mensagem_ticket | CREATE INDEX idx_ticket_mensagem_ticket ON public.ticket_mensagem USING btree (fk_ticket_id_ticket) |
| pk_ticket_mensagem | CREATE UNIQUE INDEX pk_ticket_mensagem ON public.ticket_mensagem USING btree (id_mensagem) |

### usuario

| Índice | Definição |
|---|---|
| pk_usuario | CREATE UNIQUE INDEX pk_usuario ON public.usuario USING btree (id_usuario) |
| uq_usuario_email | CREATE UNIQUE INDEX uq_usuario_email ON public.usuario USING btree (email) |

## 4. Justificativas técnicas

- PRIMARY KEY: identificação única dos registros.
- UNIQUE: prevenção de duplicidades conforme as regras de integridade.
- Índices sobre chaves estrangeiras: apoio a junções e consultas relacionais.
- Índices compostos: apoio a consultas com múltiplos critérios.
- Índices parciais: redução do conjunto indexado conforme o predicado.
- Índices de catálogo: apoio aos filtros e à ordenação de produtos.
- Índices administrativos: apoio à moderação e validação.
- Índices da fila: apoio ao processamento assíncrono de eventos.
- Índices de notificações: apoio às consultas por usuário e pedido.

## 5. Referências técnicas

- [Desempenho de consultas](../../docs/desempenho-consultas.md)
- [Cache e otimização de consultas](../../docs/cache-e-otimizacao-consultas.md)
- [Evidência das restrições](../../docs/evidencias/modelagem-fisica/restricoes.csv)
- [Evidência dos índices](../../docs/evidencias/modelagem-fisica/indices.csv)
- [Esquema físico PostgreSQL](../../docs/evidencias/modelagem-fisica/schema-postgresql.sql)

## 6. Justificativas individuais dos índices

As justificativas descrevem a finalidade técnica de cada índice com base em sua definição física. Não representam, isoladamente, comprovação de ganho de desempenho.

| Tabela | Índice | Justificativa |
|---|---|---|
| avaliacao | idx_avaliacao_fila_moderacao_data | Apoiar a fila de moderação e a ordenação cronológica das avaliações sinalizadas. |
| avaliacao | idx_avaliacao_produto | Consultar avaliações vinculadas a determinado produto. |
| avaliacao | idx_avaliacao_usuario | Consultar avaliações realizadas por determinado usuário. |
| avaliacao | pk_avaliacao | Garantir a identificação única dos registros pela chave primária (id_avaliacao) e apoiar consultas por essa chave. |
| carrinho | pk_carrinho | Garantir a identificação única dos registros pela chave primária (id_carrinho) e apoiar consultas por essa chave. |
| carrinho | uq_carrinho_usuario | Garantir no máximo um carrinho por usuário. |
| categoria | pk_categoria | Garantir a identificação única dos registros pela chave primária (id_categoria) e apoiar consultas por essa chave. |
| endereco_de_entrega | pk_endereco_de_entrega | Garantir a identificação única dos registros pela chave primária (id_endereco) e apoiar consultas por essa chave. |
| estoque | pk_estoque | Garantir a identificação única dos registros pela chave primária (id_estoque) e apoiar consultas por essa chave. |
| estoque | uq_estoque_produto | Garantir no máximo um registro de estoque por produto. |
| fila_evento_pedido | idx_fila_evento_pedido_lock | Localizar eventos em processamento com bloqueios expirados. |
| fila_evento_pedido | idx_fila_evento_pedido_pedido | Consultar eventos vinculados a determinado pedido. |
| fila_evento_pedido | idx_fila_evento_pedido_pendentes | Apoiar a seleção de eventos por status, disponibilidade e identificador. |
| fila_evento_pedido | pk_fila_evento_pedido | Garantir a identificação única dos registros pela chave primária (id_evento) e apoiar consultas por essa chave. |
| fila_evento_pedido | uq_fila_evento_pedido_evento_id | Impedir o registro duplicado do identificador de evento. |
| historico_pedido | idx_historico_pedido | Consultar o histórico associado ao pedido. |
| historico_pedido | pk_historico_pedido | Garantir a identificação única dos registros pela chave primária (id_historico) e apoiar consultas por essa chave. |
| imagem | idx_imagem_produto | Recuperar as imagens associadas ao produto. |
| imagem | pk_imagem | Garantir a identificação única dos registros pela chave primária (id_imagem) e apoiar consultas por essa chave. |
| item_carrinho | idx_item_carrinho_produto | Localizar itens de carrinho vinculados ao produto. |
| item_carrinho | pk_item_carrinho | Garantir a identificação única dos registros pela chave primária (fk_carrinho_id_carrinho, numero_item) e apoiar consultas por essa chave. |
| item_pedido | idx_item_pedido_produto | Localizar itens de pedidos vinculados ao produto. |
| item_pedido | pk_item_pedido | Garantir a identificação única dos registros pela chave primária (fk_pedido_id_pedidos, numero_item) e apoiar consultas por essa chave. |
| loja | idx_loja_usuario | Consultar lojas associadas ao usuário responsável. |
| loja | pk_loja | Garantir a identificação única dos registros pela chave primária (id_loja) e apoiar consultas por essa chave. |
| notificacao_pedido | idx_notificacao_pedido_pedido | Consultar notificações associadas ao pedido. |
| notificacao_pedido | idx_notificacao_pedido_usuario | Recuperar notificações por usuário em ordem decrescente de envio. |
| notificacao_pedido | pk_notificacao_pedido | Garantir a identificação única dos registros pela chave primária (id_notificacao) e apoiar consultas por essa chave. |
| notificacao_pedido | uq_notificacao_pedido_evento_destinatario | Evitar notificações duplicadas para a mesma combinação de evento, tipo de destinatário e e-mail. |
| pagamento | idx_pagamento_pedido | Consultar pagamentos associados ao pedido. |
| pagamento | pk_pagamento | Garantir a identificação única dos registros pela chave primária (id_pagamento) e apoiar consultas por essa chave. |
| pagamento | uq_pagamento_chave_idempotencia | Impedir a repetição de chaves de idempotência não nulas. |
| pedido | idx_pedido_endereco | Apoiar consultas e junções entre pedidos e endereços de entrega. |
| pedido | idx_pedido_usuario | Consultar pedidos associados ao comprador. |
| pedido | pk_pedido | Garantir a identificação única dos registros pela chave primária (id_pedidos) e apoiar consultas por essa chave. |
| personalizacao | idx_personalizacao_produto | Consultar solicitações de personalização por produto. |
| personalizacao | idx_personalizacao_usuario | Consultar solicitações de personalização por usuário. |
| personalizacao | pk_personalizacao | Garantir a identificação única dos registros pela chave primária (id_personalizacao) e apoiar consultas por essa chave. |
| produto | idx_produto_catalogo_preco | Apoiar filtros por preço e ordenação do catálogo de produtos aprovados, não excluídos e não pausados. |
| produto | idx_produto_catalogo_tecnica | Apoiar filtros e consultas de técnicas artesanais no catálogo público. |
| produto | idx_produto_categoria | Consultar produtos associados a determinada categoria. |
| produto | idx_produto_loja | Consultar produtos associados a determinada loja. |
| produto | idx_produto_pendente_validacao | Apoiar consultas administrativas de produtos pendentes de validação e não excluídos. |
| produto | idx_produto_visibilidade | Apoiar consultas de produtos por loja e condições de exclusão e pausa. |
| produto | pk_produto | Garantir a identificação única dos registros pela chave primária (id_produto) e apoiar consultas por essa chave. |
| recuperacao_senha | idx_recuperacao_usuario | Consultar solicitações de recuperação de senha associadas ao usuário. |
| recuperacao_senha | pk_recuperacao_senha | Garantir a identificação única dos registros pela chave primária (id_recuperacao) e apoiar consultas por essa chave. |
| recuperacao_senha | uq_recuperacao_token | Garantir a unicidade do hash do token de recuperação. |
| tentativa_login | tentativa_login_pkey | Garantir a identificação única dos registros pela chave primária (email) e apoiar consultas por essa chave. |
| ticket | idx_ticket_usuario | Consultar chamados de suporte associados ao usuário. |
| ticket | pk_ticket | Garantir a identificação única dos registros pela chave primária (id_ticket) e apoiar consultas por essa chave. |
| ticket_mensagem | idx_ticket_mensagem_ticket | Recuperar mensagens associadas ao chamado de suporte. |
| ticket_mensagem | pk_ticket_mensagem | Garantir a identificação única dos registros pela chave primária (id_mensagem) e apoiar consultas por essa chave. |
| usuario | pk_usuario | Garantir a identificação única dos registros pela chave primária (id_usuario) e apoiar consultas por essa chave. |
| usuario | uq_usuario_email | Garantir a unicidade do e-mail cadastrado. |
