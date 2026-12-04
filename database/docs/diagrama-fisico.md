# Diagrama físico do banco de dados — Origem

## 1. Estrutura física instalada

Diagrama gerado a partir do catálogo do PostgreSQL 17.11 em 04/12/2026.

Representa 21 tabelas, 172 atributos e 25 chaves estrangeiras.

```mermaid
erDiagram
    avaliacao {
        integer id_avaliacao PK "NOT NULL"
        smallint nota "NOT NULL"
        text comentario "NULL"
        timestamp data_avaliacao "NOT NULL"
        integer fk_usuario_id_usuario FK "NOT NULL"
        integer fk_produto_id_produto FK "NOT NULL"
        varchar(20) status "NOT NULL"
        varchar(50) motivo "NULL"
        timestamp sinalizada_em "NULL"
        timestamp moderada_em "NULL"
    }

    carrinho {
        integer id_carrinho PK "NOT NULL"
        varchar(30) status "NOT NULL"
        timestamp data_criacao "NOT NULL"
        integer fk_usuario_id_usuario FK, UK "NOT NULL"
    }

    categoria {
        integer id_categoria PK "NOT NULL"
        varchar(100) nome "NOT NULL"
        text descricao "NULL"
    }

    endereco_de_entrega {
        integer id_endereco PK "NOT NULL"
        varchar(200) logradouro "NOT NULL"
        varchar(100) bairro "NOT NULL"
        varchar(100) cidade "NOT NULL"
        char(11) cpf "NOT NULL"
    }

    estoque {
        integer id_estoque PK "NOT NULL"
        integer quantidade_disponivel "NOT NULL"
        integer ponto_reposicao "NOT NULL"
        integer fk_produto_id_produto FK, UK "NOT NULL"
    }

    fila_evento_pedido {
        integer id_evento PK "NOT NULL"
        varchar(120) evento_id UK "NOT NULL"
        varchar(60) tipo_evento "NOT NULL"
        smallint versao_payload "NOT NULL"
        integer fk_pedido_id_pedidos FK "NOT NULL"
        jsonb payload "NOT NULL"
        varchar(20) status "NOT NULL"
        integer tentativas "NOT NULL"
        integer max_tentativas "NOT NULL"
        timestamp disponivel_em "NOT NULL"
        varchar(120) reservado_por "NULL"
        timestamp reservado_em "NULL"
        timestamp lock_expira_em "NULL"
        timestamp processado_em "NULL"
        timestamp falhou_em "NULL"
        text ultimo_erro "NULL"
        text resultado_resumo "NULL"
        timestamp criado_em "NOT NULL"
        timestamp atualizado_em "NOT NULL"
    }

    historico_pedido {
        integer id_historico PK "NOT NULL"
        varchar(30) status "NOT NULL"
        text observacao "NULL"
        timestamp data "NOT NULL"
        integer fk_pedido_id_pedidos FK "NOT NULL"
    }

    imagem {
        integer id_imagem PK "NOT NULL"
        text url "NOT NULL"
        integer fk_produto_id_produto FK "NOT NULL"
    }

    item_carrinho {
        integer numero_item PK "NOT NULL"
        integer quantidade "NOT NULL"
        numeric(10,2) preco_unitario "NOT NULL"
        integer fk_produto_id_produto FK "NOT NULL"
        integer fk_carrinho_id_carrinho FK, PK "NOT NULL"
    }

    item_pedido {
        integer numero_item PK "NOT NULL"
        numeric(10,2) preco_unitario "NOT NULL"
        numeric(10,2) subtotal "NOT NULL"
        integer quantidade "NOT NULL"
        integer fk_pedido_id_pedidos FK, PK "NOT NULL"
        integer fk_produto_id_produto FK "NOT NULL"
    }

    loja {
        integer id_loja PK "NOT NULL"
        varchar(150) nome "NOT NULL"
        text descricao "NULL"
        integer fk_usuario_id_usuario FK "NOT NULL"
        varchar(150) regiao "NULL"
        text foto "NULL"
        text foto_capa "NULL"
        varchar(200) redes_sociais "NULL"
        jsonb tecnicas "NOT NULL"
        jsonb certificacoes "NOT NULL"
        varchar(300) dados_bancarios "NULL"
        jsonb configuracao_envio "NULL"
    }

    notificacao_pedido {
        integer id_notificacao PK "NOT NULL"
        varchar(120) evento_id UK "NOT NULL"
        integer fk_pedido_id_pedidos FK "NOT NULL"
        integer fk_usuario_id_usuario FK "NOT NULL"
        varchar(20) destinatario_tipo UK "NOT NULL"
        varchar(254) destinatario_email UK "NOT NULL"
        varchar(20) canal "NOT NULL"
        varchar(200) assunto "NOT NULL"
        text mensagem "NOT NULL"
        varchar(20) status "NOT NULL"
        boolean lida "NOT NULL"
        timestamp enviada_em "NOT NULL"
    }

    pagamento {
        integer id_pagamento PK "NOT NULL"
        timestamp data "NOT NULL"
        numeric(10,2) valor "NOT NULL"
        varchar(30) status "NOT NULL"
        varchar(30) forma_pagamento "NOT NULL"
        integer fk_pedido_id_pedidos FK "NOT NULL"
        varchar(120) chave_idempotencia "NULL"
        text motivo "NULL"
    }

    pedido {
        integer id_pedidos PK "NOT NULL"
        timestamp data "NOT NULL"
        varchar(30) status "NOT NULL"
        integer fk_usuario_id_usuario FK "NOT NULL"
        integer fk_endereco_de_entrega_id_endereco FK "NOT NULL"
        numeric(10,2) valor_frete "NOT NULL"
    }

    personalizacao {
        integer id_personalizacao PK "NOT NULL"
        integer fk_usuario_id_usuario FK "NOT NULL"
        integer fk_produto_id_produto FK "NOT NULL"
        varchar(100) cor "NULL"
        varchar(100) tamanho "NULL"
        varchar(200) inscricao "NULL"
        text detalhes "NULL"
        text mensagem "NOT NULL"
        varchar(20) status "NOT NULL"
        integer prazo_adicional_dias "NOT NULL"
        numeric(10,2) preco_adicional "NOT NULL"
        timestamp criado_em "NOT NULL"
    }

    produto {
        integer id_produto PK "NOT NULL"
        varchar(150) nome "NOT NULL"
        text descricao "NULL"
        varchar(100) tecnica "NOT NULL"
        numeric(10,2) preco "NOT NULL"
        varchar(150) origem "NOT NULL"
        varchar(30) modalidade_producao "NOT NULL"
        boolean peca_unica "NOT NULL"
        integer fk_loja_id_loja FK "NOT NULL"
        integer fk_categoria_id_categoria FK "NOT NULL"
        boolean pausado "NOT NULL"
        boolean excluido "NOT NULL"
        varchar(20) status_validacao "NOT NULL"
        boolean selo_ativo "NOT NULL"
        text justificativa_validacao "NULL"
        timestamp enviado_em "NULL"
        timestamp decidido_em "NULL"
        integer decidido_por_id FK "NULL"
        text sku "NULL"
        text material "NULL"
        text dimensoes "NULL"
        numeric(10,2) peso "NOT NULL"
        text certificado "NULL"
        text informacoes_origem "NULL"
        integer prazo_producao_dias "NULL"
        integer capacidade_producao "NULL"
    }

    recuperacao_senha {
        integer id_recuperacao PK "NOT NULL"
        integer fk_usuario_id_usuario FK "NOT NULL"
        char(64) token_hash UK "NOT NULL"
        timestamp expira_em "NOT NULL"
        timestamp usado_em "NULL"
        timestamp criado_em "NOT NULL"
    }

    tentativa_login {
        varchar(254) email PK "NOT NULL"
        integer tentativas "NOT NULL"
        timestamp bloqueado_ate "NULL"
        timestamp atualizado_em "NOT NULL"
    }

    ticket {
        integer id_ticket PK "NOT NULL"
        integer fk_usuario_id_usuario FK "NOT NULL"
        varchar(150) assunto "NOT NULL"
        varchar(30) status "NOT NULL"
        varchar(20) prioridade "NOT NULL"
        varchar(30) categoria "NULL"
        timestamp criado_em "NOT NULL"
        timestamp atualizado_em "NOT NULL"
    }

    ticket_mensagem {
        integer id_mensagem PK "NOT NULL"
        integer fk_ticket_id_ticket FK "NOT NULL"
        varchar(20) autor "NOT NULL"
        text texto "NOT NULL"
        varchar(30) categoria "NULL"
        jsonb sugestoes "NOT NULL"
        timestamp criado_em "NOT NULL"
    }

    usuario {
        integer id_usuario PK "NOT NULL"
        varchar(150) nome "NOT NULL"
        varchar(254) email UK "NOT NULL"
        varchar(255) senha "NOT NULL"
        varchar(20) telefone "NULL"
        varchar(20) usuario_tipo "NOT NULL"
        varchar(100) funcao "NULL"
    }

    usuario ||..o{ loja : fk_loja_usuario
    categoria ||..o{ produto : fk_produto_categoria
    loja ||..o{ produto : fk_produto_loja
    usuario |o..o{ produto : produto_decidido_por_id_fkey
    produto ||..o| estoque : fk_estoque_produto
    produto ||..o{ imagem : fk_imagem_produto
    usuario ||..o| carrinho : fk_carrinho_usuario
    carrinho ||--o{ item_carrinho : fk_item_carrinho_carrinho
    produto ||..o{ item_carrinho : fk_item_carrinho_produto
    endereco_de_entrega ||..o{ pedido : fk_pedido_endereco
    usuario ||..o{ pedido : fk_pedido_usuario
    pedido ||--o{ item_pedido : fk_item_pedido_pedido
    produto ||..o{ item_pedido : fk_item_pedido_produto
    pedido ||..o{ pagamento : fk_pagamento_pedido
    produto ||..o{ avaliacao : fk_avaliacao_produto
    usuario ||..o{ avaliacao : fk_avaliacao_usuario
    pedido ||..o{ historico_pedido : fk_historico_pedido
    usuario ||..o{ recuperacao_senha : fk_recuperacao_usuario
    usuario ||..o{ ticket : fk_ticket_usuario
    ticket ||..o{ ticket_mensagem : fk_ticket_mensagem_ticket
    produto ||..o{ personalizacao : fk_personalizacao_produto
    usuario ||..o{ personalizacao : fk_personalizacao_usuario
    pedido ||..o{ fila_evento_pedido : fk_fila_evento_pedido_pedido
    pedido ||..o{ notificacao_pedido : fk_notificacao_pedido_pedido
    usuario ||..o{ notificacao_pedido : fk_notificacao_pedido_usuario
```

## 2. Estruturas auxiliares de segurança

As tabelas abaixo são criadas sob demanda pelo backend e não estavam presentes no levantamento inicial.

```mermaid
erDiagram
    tokens_revogados {
        varchar(64) token_hash PK
        bigint expira_em "NOT NULL"
    }
    sessoes_invalidadas_usuario {
        varchar(64) usuario_id PK
        bigint invalidado_ate "NOT NULL"
        integer versao_sessao "NOT NULL DEFAULT 1"
    }
```

A associação entre usuario_id e usuario é realizada pela aplicação, sem chave estrangeira declarada.

## 3. Legenda

- PK: chave primária.
- FK: chave estrangeira.
- UK: atributo integrante de restrição UNIQUE.
- NULL: atributo que admite valor nulo.
- NOT NULL: atributo obrigatório.
- Linha contínua: relacionamento identificador.
- Linha tracejada: relacionamento não identificador.

As cardinalidades representam as restrições físicas declaradas, não todas as regras de negócio da aplicação.

## 4. Referências

- [Visualizar diagrama completo em SVG](diagrama-fisico.svg)

- [Código-fonte Mermaid](diagrama-fisico.mmd)
- [Modelagem física](modelagem-fisica.md)
- [Dicionário de dados](dicionario-dados.md)
- [Índices e restrições](indices-e-restricoes.md)
- [Esquema PostgreSQL](../../docs/evidencias/modelagem-fisica/schema-postgresql.sql)
