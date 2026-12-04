# Dicionário de dados — Origem

Fonte: PostgreSQL 17.11, schema public.
Data do levantamento: 04/12/2026.

PK = chave primária; FK = chave estrangeira; UQ = restrição de unicidade.

## avaliacao

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_avaliacao | integer | Não | — | BY DEFAULT | PK |
| nota | smallint | Não | — | — | — |
| comentario | text | Sim | — | — | — |
| data_avaliacao | timestamp without time zone | Não | — | — | — |
| fk_usuario_id_usuario | integer | Não | — | — | FK |
| fk_produto_id_produto | integer | Não | — | — | FK |
| status | character varying(20) | Não | 'PUBLICADO'::character varying | — | — |
| motivo | character varying(50) | Sim | — | — | — |
| sinalizada_em | timestamp without time zone | Sim | — | — | — |
| moderada_em | timestamp without time zone | Sim | — | — | — |

## carrinho

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_carrinho | integer | Não | — | BY DEFAULT | PK |
| status | character varying(30) | Não | — | — | — |
| data_criacao | timestamp without time zone | Não | — | — | — |
| fk_usuario_id_usuario | integer | Não | — | — | FK, UQ |

## categoria

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_categoria | integer | Não | — | BY DEFAULT | PK |
| nome | character varying(100) | Não | — | — | — |
| descricao | text | Sim | — | — | — |

## endereco_de_entrega

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_endereco | integer | Não | — | BY DEFAULT | PK |
| logradouro | character varying(200) | Não | — | — | — |
| bairro | character varying(100) | Não | — | — | — |
| cidade | character varying(100) | Não | — | — | — |
| cpf | character(11) | Não | — | — | — |

## estoque

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_estoque | integer | Não | — | BY DEFAULT | PK |
| quantidade_disponivel | integer | Não | — | — | — |
| ponto_reposicao | integer | Não | — | — | — |
| fk_produto_id_produto | integer | Não | — | — | FK, UQ |

## fila_evento_pedido

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_evento | integer | Não | — | BY DEFAULT | PK |
| evento_id | character varying(120) | Não | — | — | UQ |
| tipo_evento | character varying(60) | Não | — | — | — |
| versao_payload | smallint | Não | 1 | — | — |
| fk_pedido_id_pedidos | integer | Não | — | — | FK |
| payload | jsonb | Não | — | — | — |
| status | character varying(20) | Não | 'PENDENTE'::character varying | — | — |
| tentativas | integer | Não | 0 | — | — |
| max_tentativas | integer | Não | 3 | — | — |
| disponivel_em | timestamp without time zone | Não | now() | — | — |
| reservado_por | character varying(120) | Sim | — | — | — |
| reservado_em | timestamp without time zone | Sim | — | — | — |
| lock_expira_em | timestamp without time zone | Sim | — | — | — |
| processado_em | timestamp without time zone | Sim | — | — | — |
| falhou_em | timestamp without time zone | Sim | — | — | — |
| ultimo_erro | text | Sim | — | — | — |
| resultado_resumo | text | Sim | — | — | — |
| criado_em | timestamp without time zone | Não | now() | — | — |
| atualizado_em | timestamp without time zone | Não | now() | — | — |

## historico_pedido

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_historico | integer | Não | — | BY DEFAULT | PK |
| status | character varying(30) | Não | — | — | — |
| observacao | text | Sim | — | — | — |
| data | timestamp without time zone | Não | — | — | — |
| fk_pedido_id_pedidos | integer | Não | — | — | FK |

## imagem

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_imagem | integer | Não | — | BY DEFAULT | PK |
| url | text | Não | — | — | — |
| fk_produto_id_produto | integer | Não | — | — | FK |

## item_carrinho

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| numero_item | integer | Não | — | — | PK |
| quantidade | integer | Não | — | — | — |
| preco_unitario | numeric(10,2) | Não | — | — | — |
| fk_produto_id_produto | integer | Não | — | — | FK |
| fk_carrinho_id_carrinho | integer | Não | — | — | FK, PK |

## item_pedido

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| numero_item | integer | Não | — | — | PK |
| preco_unitario | numeric(10,2) | Não | — | — | — |
| subtotal | numeric(10,2) | Não | — | — | — |
| quantidade | integer | Não | — | — | — |
| fk_pedido_id_pedidos | integer | Não | — | — | FK, PK |
| fk_produto_id_produto | integer | Não | — | — | FK |

## loja

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_loja | integer | Não | — | BY DEFAULT | PK |
| nome | character varying(150) | Não | — | — | — |
| descricao | text | Sim | — | — | — |
| fk_usuario_id_usuario | integer | Não | — | — | FK |
| regiao | character varying(150) | Sim | — | — | — |
| foto | text | Sim | — | — | — |
| foto_capa | text | Sim | — | — | — |
| redes_sociais | character varying(200) | Sim | — | — | — |
| tecnicas | jsonb | Não | '[]'::jsonb | — | — |
| certificacoes | jsonb | Não | '[]'::jsonb | — | — |
| dados_bancarios | character varying(300) | Sim | — | — | — |
| configuracao_envio | jsonb | Sim | — | — | — |

## notificacao_pedido

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_notificacao | integer | Não | — | BY DEFAULT | PK |
| evento_id | character varying(120) | Não | — | — | UQ |
| fk_pedido_id_pedidos | integer | Não | — | — | FK |
| fk_usuario_id_usuario | integer | Não | — | — | FK |
| destinatario_tipo | character varying(20) | Não | — | — | UQ |
| destinatario_email | character varying(254) | Não | — | — | UQ |
| canal | character varying(20) | Não | 'IN_APP'::character varying | — | — |
| assunto | character varying(200) | Não | — | — | — |
| mensagem | text | Não | ''::text | — | — |
| status | character varying(20) | Não | 'DISPONIVEL'::character varying | — | — |
| lida | boolean | Não | false | — | — |
| enviada_em | timestamp without time zone | Não | now() | — | — |

## pagamento

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_pagamento | integer | Não | — | BY DEFAULT | PK |
| data | timestamp without time zone | Não | — | — | — |
| valor | numeric(10,2) | Não | — | — | — |
| status | character varying(30) | Não | — | — | — |
| forma_pagamento | character varying(30) | Não | — | — | — |
| fk_pedido_id_pedidos | integer | Não | — | — | FK |
| chave_idempotencia | character varying(120) | Sim | — | — | — |
| motivo | text | Sim | — | — | — |

## pedido

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_pedidos | integer | Não | — | BY DEFAULT | PK |
| data | timestamp without time zone | Não | — | — | — |
| status | character varying(30) | Não | — | — | — |
| fk_usuario_id_usuario | integer | Não | — | — | FK |
| fk_endereco_de_entrega_id_endereco | integer | Não | — | — | FK |
| valor_frete | numeric(10,2) | Não | 0 | — | — |

## personalizacao

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_personalizacao | integer | Não | — | BY DEFAULT | PK |
| fk_usuario_id_usuario | integer | Não | — | — | FK |
| fk_produto_id_produto | integer | Não | — | — | FK |
| cor | character varying(100) | Sim | — | — | — |
| tamanho | character varying(100) | Sim | — | — | — |
| inscricao | character varying(200) | Sim | — | — | — |
| detalhes | text | Sim | — | — | — |
| mensagem | text | Não | — | — | — |
| status | character varying(20) | Não | 'ENVIADA'::character varying | — | — |
| prazo_adicional_dias | integer | Não | 0 | — | — |
| preco_adicional | numeric(10,2) | Não | 0 | — | — |
| criado_em | timestamp without time zone | Não | now() | — | — |

## produto

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_produto | integer | Não | — | BY DEFAULT | PK |
| nome | character varying(150) | Não | — | — | — |
| descricao | text | Sim | — | — | — |
| tecnica | character varying(100) | Não | — | — | — |
| preco | numeric(10,2) | Não | — | — | — |
| origem | character varying(150) | Não | — | — | — |
| modalidade_producao | character varying(30) | Não | — | — | — |
| peca_unica | boolean | Não | — | — | — |
| fk_loja_id_loja | integer | Não | — | — | FK |
| fk_categoria_id_categoria | integer | Não | — | — | FK |
| pausado | boolean | Não | false | — | — |
| excluido | boolean | Não | false | — | — |
| status_validacao | character varying(20) | Não | 'APROVADA'::character varying | — | — |
| selo_ativo | boolean | Não | false | — | — |
| justificativa_validacao | text | Sim | — | — | — |
| enviado_em | timestamp without time zone | Sim | — | — | — |
| decidido_em | timestamp without time zone | Sim | — | — | — |
| decidido_por_id | integer | Sim | — | — | FK |
| sku | text | Sim | — | — | — |
| material | text | Sim | — | — | — |
| dimensoes | text | Sim | — | — | — |
| peso | numeric(10,2) | Não | 0 | — | — |
| certificado | text | Sim | — | — | — |
| informacoes_origem | text | Sim | — | — | — |
| prazo_producao_dias | integer | Sim | — | — | — |
| capacidade_producao | integer | Sim | — | — | — |

## recuperacao_senha

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_recuperacao | integer | Não | — | BY DEFAULT | PK |
| fk_usuario_id_usuario | integer | Não | — | — | FK |
| token_hash | character(64) | Não | — | — | UQ |
| expira_em | timestamp without time zone | Não | — | — | — |
| usado_em | timestamp without time zone | Sim | — | — | — |
| criado_em | timestamp without time zone | Não | now() | — | — |

## tentativa_login

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| email | character varying(254) | Não | — | — | PK |
| tentativas | integer | Não | 0 | — | — |
| bloqueado_ate | timestamp without time zone | Sim | — | — | — |
| atualizado_em | timestamp without time zone | Não | now() | — | — |

## ticket

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_ticket | integer | Não | — | BY DEFAULT | PK |
| fk_usuario_id_usuario | integer | Não | — | — | FK |
| assunto | character varying(150) | Não | — | — | — |
| status | character varying(30) | Não | 'TRIAGEM_INTELIGENTE'::character varying | — | — |
| prioridade | character varying(20) | Não | 'NORMAL'::character varying | — | — |
| categoria | character varying(30) | Sim | — | — | — |
| criado_em | timestamp without time zone | Não | now() | — | — |
| atualizado_em | timestamp without time zone | Não | now() | — | — |

## ticket_mensagem

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_mensagem | integer | Não | — | BY DEFAULT | PK |
| fk_ticket_id_ticket | integer | Não | — | — | FK |
| autor | character varying(20) | Não | — | — | — |
| texto | text | Não | — | — | — |
| categoria | character varying(30) | Sim | — | — | — |
| sugestoes | jsonb | Não | '[]'::jsonb | — | — |
| criado_em | timestamp without time zone | Não | now() | — | — |

## usuario

| Coluna | Tipo | Nulo | Padrão | Identidade | Chave |
|---|---|---|---|---|---|
| id_usuario | integer | Não | — | BY DEFAULT | PK |
| nome | character varying(150) | Não | — | — | — |
| email | character varying(254) | Não | — | — | UQ |
| senha | character varying(255) | Não | — | — | — |
| telefone | character varying(20) | Sim | — | — | — |
| usuario_tipo | character varying(20) | Não | — | — | — |
| funcao | character varying(100) | Sim | — | — | — |

## Estruturas auxiliares de segurança

As tabelas de revogação e versionamento de sessões estão descritas em [Modelagem física](modelagem-fisica.md).

As chaves compostas e os destinos das chaves estrangeiras estão detalhados em [Índices e restrições](indices-e-restricoes.md).
