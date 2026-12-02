# Fila Durável e Processamento Assíncrono Pós-Pedido (Card #20)

Este documento descreve a arquitetura, o contrato versionado de evento, os destinatários elegíveis, as rotas reais de consulta e permissões, as garantias efetivas de consistência e idempotência, a inicialização do worker nos ambientes suportados, a convivência com o card #50 e o roteiro operacional de validação e recuperação de falhas.

---

## 1. Trabalho já existente, escopo e escolha da tarefa real pós-pedido

### Separação em relação à demonstração `.NET`
- **`backend/backend/Origem.Concorrencia/` (.NET 10, `ADR-003`):** é **outra aplicação**, independente, voltada a demonstração didática em memória (`Channel<MensagemPedido>` + `BackgroundService`) para o produto `prd_201` na porta `:5000`, sem persistência PostgreSQL nem integração ao checkout real.
- **`backend/app/src/routes/demo.routes.ts`:** rota demonstrativa `/demo/compras` em memória no Express, também desacoplada do checkout real.
- **Fluxo real integrado neste card:** `POST /pedidos/checkout` no backend principal Express (`backend/app/src/repositories/pedido.repository.ts`), conectado ao PostgreSQL 17.

### Tarefa real pós-pedido escolhida e justificativa
**Tarefa escolhida:** **Geração e persistência assíncrona de notificações de pedido (`IN_APP`) na tabela `notificacao_pedido` para o comprador e para os artesãos elegíveis**, consumidas em processo dedicado (`src/worker.ts`) e expostas de forma autenticada na API.

**Destinatários elegíveis (gerados em `montarNotificacoesPedidoCriado`):**
1. **Comprador (`COMPRADOR`):** o usuário dono do pedido (`pedido.usuarioId`), recebendo o resumo completo dos itens, status, frete e total.
2. **Artesãos elegíveis (`ARTESAO`):** cada usuário dono de loja (`loja.usuarioId`) que possua ao menos um item no pedido. Em pedidos multiloja ou com múltiplos itens do mesmo artesão, os itens são consolidados por artesão (uma única notificação por artesão elegível, listando apenas os itens da sua loja).

**Justificativa técnica:**
1. **Checkout rápido e resiliente (inclusive com worker desligado):** `POST /pedidos/checkout` conclui e responde `201 Created` preservando integralmente o contrato de `docs/ContratoDeAPI.md` (seção 2.6), a reserva de estoque e o rollback em erro, sem aguardar o processamento das notificações.
2. **Idempotência real sem janela de duplicação externa:** em vez de disparar SMTP fora de transação (o que abriria janela para e-mails duplicados em queda antes do commit ou corrida de lease vencido), o efeito de negócio é persistido na mesma transação ACID da conclusão do evento com chave única `(evento_id, destinatario_tipo, destinatario_email)`.
3. **Sem novas bibliotecas nem novo broker externo:** usa o PostgreSQL 17 (`ADR-001`, `ADR-005`, `ADR-009`) como fila durável (*Transactional Outbox*).

---

## 2. Contrato Versionado do Evento, Payload Mínimo e Identificador Estável

Definido em `backend/app/src/services/eventos-pedido.contract.ts`:

- **Tipo de evento (`tipo_evento`):** `pedido.criado`
- **Versão do contrato (`versao` / `versao_payload`):** `1` (armazenada tanto na coluna `versao_payload SMALLINT` da tabela `fila_evento_pedido` quanto no campo `versao` do payload JSONB).
- **Política de evolução do contrato:** alterações aditivas opcionais mantêm compatibilidade; alterações estruturais incrementam `versao_payload` e exigem validação dedicada no consumidor (`validarPayloadPedidoCriado`).
- **Identificador estável (`evento_id`):** determinístico no formato `pedido.criado:<pedidoId>` (ex.: `pedido.criado:501`), protegido por `UNIQUE (evento_id)` (`uq_fila_evento_pedido_evento_id`).
- **Payload mínimo (JSONB, versão `1`, sem PII sensível):**

```json
{
  "versao": 1,
  "eventoId": "pedido.criado:501",
  "tipoEvento": "pedido.criado",
  "pedidoId": 501,
  "usuarioId": 101,
  "statusPedido": "AGUARDANDO_PAGAMENTO",
  "valorFrete": 18,
  "valorTotal": 218,
  "quantidadeItens": 2,
  "criadoEm": "2026-12-02T12:00:00.000Z"
}
```

> **Privacidade e sanitização:** CPF, logradouro, e-mail, senha e tokens **nunca** entram no payload. Além disso, `sanitizarMensagemErro` redige URLs com credenciais, tokens Bearer/JWT, parâmetros `password`/`secret`/`token`, e-mails e CPF antes de gravar `ultimo_erro` ou registrar logs no worker.

---

## 3. Rotas Reais de Leitura e Matriz de Permissões

Rotas efetivamente declaradas em `backend/app/src/routes/pedidos.routes.ts` e montadas em `backend/app/src/routes/index.ts` e `backend/app/src/index.ts`:

| Rota canônica | Alias `/api` (Vercel/rewrite) | Autenticação | Permissão e comportamento |
|---|---|---|---|
| `GET /notificacoes` | `GET /api/notificacoes` | Obrigatória (`autenticar`) | `401` sem token. `200` com todas as notificações do próprio usuário autenticado (`fk_usuario_id_usuario = req.usuario.id`). |
| `GET /pedidos/notificacoes` | `GET /api/pedidos/notificacoes` | Obrigatória (`autenticar`) | Mesmo comportamento de `GET /notificacoes` sob o prefixo `/pedidos`. |
| `GET /pedidos/:id/notificacoes` | `GET /api/pedidos/:id/notificacoes` | Obrigatória (`autenticar`) | `401` sem token; `404` se `:id` for inválido ou o pedido não existir; `403` se o usuário autenticado não for nem o comprador do pedido nem artesão de loja presente nos itens; `200` retornando **apenas** a(s) notificação(ões) do próprio destinatário autenticado para aquele pedido. |

Formato de resposta (`200 OK`):
```json
{
  "notificacoes": [
    {
      "id": "1",
      "eventoId": "pedido.criado:501",
      "pedidoId": "501",
      "destinatarioTipo": "COMPRADOR",
      "canal": "IN_APP",
      "assunto": "Origem · Pedido #501 recebido",
      "mensagem": "Ola, ...",
      "status": "DISPONIVEL",
      "lida": false,
      "enviadaEm": "2026-12-02T12:00:02.000Z"
    }
  ]
}
```

---

## 4. Arquitetura e Garantias Efetivas

```mermaid
flowchart LR
    CLIENT["Comprador (POST /pedidos/checkout)"]
    API["Backend Express\npedido.repository.ts"]
    TX_PROD["Transacao ACID Produtor\npedido + itens + estoque + fila_evento_pedido"]
    QUEUE[("fila_evento_pedido\nPostgreSQL Outbox")]
    WORKER["Worker Dedicado\nsrc/worker.ts\nFOR UPDATE SKIP LOCKED"]
    TX_CONS["Transacao ACID Consumidor\n1. Valida lock + lease vigente\n2. INSERT notificacao_pedido ON CONFLICT\n3. UPDATE CONCLUIDO com fencing"]
    NOTIF[("notificacao_pedido\nCanal IN_APP com chave unica")]
    APP["Consulta Autenticada\nGET /notificacoes\nGET /pedidos/notificacoes\nGET /pedidos/:id/notificacoes"]

    CLIENT -->|"HTTP 201 Created"| API
    API --> TX_PROD
    TX_PROD -->|"Commit atomico"| QUEUE
    WORKER -->|"Recupera expirados +\nClaim SKIP LOCKED"| QUEUE
    WORKER --> TX_CONS
    TX_CONS -->|"Commit atomico\n(ou rollback integral)"| NOTIF
    TX_CONS -->|"CONCLUIDO"| QUEUE
    APP -->|"Valida vinculo ao pedido\ne filtra por usuario"| NOTIF
```

### Garantias efetivas implementadas

| Garantia | Mecanismo efetivo | Referência no código |
|---|---|---|
| **Atomicidade produtor ↔ pedido** | `filaEventoPedidoRepository.enfileirarEvento(evento, tx)` roda na mesma `prisma.$transaction` de `pedidoRepository.criarCheckout`. Rollback de estoque/validação desfaz o evento; commit garante ambos gravados. | `backend/app/src/repositories/pedido.repository.ts` |
| **Fila durável** | Tabela `fila_evento_pedido` com `PK`, `FK`, `UNIQUE (evento_id)`, `CHECK` de status/versão/tentativas e índices para consumo e recuperação. | `database/sql/13_fila_eventos_pedido.sql` e `backend/app/prisma/migrations/20261202120000_fila_eventos_pedido/migration.sql` |
| **Concorrência segura** | Claim atômico com `SELECT ... FOR UPDATE SKIP LOCKED` + `UPDATE ... RETURNING`, permitindo múltiplos workers paralelos sem disputar o mesmo evento. | `backend/app/src/repositories/fila-evento-pedido.repository.ts` (`reivindicarProximoLote`) |
| **Efetivação atômica + fencing de lease** | `efetivarNotificacoesEConcluirEvento` executa em uma única `prisma.$transaction`: (1) `SELECT ... FOR UPDATE` exigindo `status = 'PROCESSANDO' AND reservado_por = workerId AND lock_expira_em > clock_timestamp()::timestamp`; (2) `INSERT INTO notificacao_pedido ... ON CONFLICT DO NOTHING`; (3) `UPDATE fila_evento_pedido SET status = 'CONCLUIDO'` revalidando o lease vigente. Se o lease vencer antes ou durante a transação, ou ocorrer queda antes do commit, o PostgreSQL executa rollback integral e **nenhum efeito é persistido pelo worker vencido**. | `backend/app/src/repositories/fila-evento-pedido.repository.ts` |
| **Idempotência dupla** | (1) Publicação: `UNIQUE (evento_id)` + `ON CONFLICT DO NOTHING`. (2) Consumo: `notificacao_pedido` com `UNIQUE (evento_id, destinatario_tipo, destinatario_email)` + `ON CONFLICT DO NOTHING`. | `fila-evento-pedido.repository.ts` |
| **Repetição limitada e backoff** | Até `max_tentativas` (padrão `3`). Falha transitória reagenda para `PENDENTE` com backoff exponencial `min(base * 2^(tentativa - 1), teto)`. Ao esgotar tentativas, marca estado terminal `FALHOU` com `falhou_em` e `ultimo_erro` sanitizado. | `eventos-pedido.contract.ts`, `fila-evento-pedido.repository.ts`, `processador-eventos-pedido.service.ts` |
| **Recuperação de lease expirado** | Antes de cada ciclo, `recuperarEventosExpirados()` analisa eventos em `PROCESSANDO` com `lock_expira_em <= clock_timestamp()::timestamp`: devolve para `PENDENTE` se `tentativas < max_tentativas`, ou marca `FALHOU` se atingiu o limite. | `fila-evento-pedido.repository.ts` (`recuperarEventosExpirados`) |
| **Diagnóstico sem PII/segredos** | `sanitizarMensagemErro` redige URLs com credenciais, tokens Bearer/JWT, segredos `password`/`secret`/`token`, e-mails e CPF em `ultimo_erro` e logs do worker. | `eventos-pedido.contract.ts`, `fila-evento-pedido.repository.ts`, `worker.ts` |

### Migração própria e convivência com o card #50
- Script SQL idempotente próprio: **`database/sql/13_fila_eventos_pedido.sql`**, numerado como `13` para conviver sem colisão com `database/sql/12_indices_desempenho_consultas.sql` do card #50 (`card50-indices-consultas`).
- Migração Prisma própria: `backend/app/prisma/migrations/20261202120000_fila_eventos_pedido/migration.sql` (DDL idêntico à `13_fila_eventos_pedido.sql`, incluindo bloco `DO $$` atômico `DROP CHECK → UPDATE → ADD CHECK` para upgrade seguro de registros legados `smtp`/`log` + `ENVIADA`).
- Na integração combinada com o card #50, as listas em `backend/app/src/lib/setup-db.ts` (`MIGRACOES_IDEMPOTENTES`) e `backend/app/tests/setup.ts` devem preservar ambas na ordem:
  1. `07_suporte_exclusao_logica_produto.sql`
  2. `08_integracao_persistencia.sql`
  3. `11_regras_integridade_complementares.sql`
  4. `12_indices_desempenho_consultas.sql` *(card #50)*
  5. `13_fila_eventos_pedido.sql` *(card #20)*

---

## 5. Inicialização do Worker e Ambientes Suportados

### Variáveis de ambiente (`backend/app/.env.example`)
| Variável | Descrição | Padrão |
|---|---|---|
| `FILA_PEDIDOS_INTERVALO_MS` | Intervalo de polling quando a fila está ociosa (ms) | `2000` |
| `FILA_PEDIDOS_LOTE` | Máximo de eventos reivindicados por ciclo | `5` |
| `FILA_PEDIDOS_LEASE_MS` | Duração do lock (`lock_expira_em`) antes de recuperação (ms) | `30000` |
| `FILA_PEDIDOS_MAX_TENTATIVAS` | Limite máximo de tentativas antes de `FALHOU` | `3` |
| `FILA_PEDIDOS_BACKOFF_BASE_MS` | Base do backoff exponencial após falha (ms) | `2000` |
| `FILA_PEDIDOS_BACKOFF_TETO_MS` | Teto do backoff exponencial (ms) | `60000` |

### Onde o worker executa (ambientes suportados)
1. **Desenvolvimento local (Node.js 20+/24 — processos separados):**
   ```bash
   cd backend/app
   npx prisma generate
   npm run prisma:migrate:deploy
   npm run build

   # Terminal 1 (API)
   npm run dev          # ou: npm start

   # Terminal 2 (Worker dedicado)
   npm run worker:dev   # ou: npm run worker
   ```
2. **Docker Compose (`compose.yaml` — ambiente orquestrado suportado):**
   O serviço `worker-pedidos` reutiliza a imagem de `backend/app/Dockerfile` (`target: runtime`) com `command: ["node", "dist/worker.js"]` e `depends_on` em `postgres` (`service_healthy`) e `backend` (`service_healthy`, que aplica as migrações idempotentes quando `AUTO_SETUP_DB=true`):
   ```bash
   docker compose up --build -d postgres backend worker-pedidos
   docker compose logs -f worker-pedidos
   ```
3. **Ambiente NÃO suportado para loop contínuo (Vercel / serverless):**
   Em `vercel.json` / `Dockerfile.vercel`, o backend atende requisições HTTP em container orientado a tráfego; não há garantia de processo em segundo plano contínuo. O worker deve rodar como serviço dedicado (`worker-pedidos` no Compose ou processo Node dedicado) apontando para o mesmo PostgreSQL.

---

## 6. Operação: Diagnóstico e Recuperação de Falhas

### Diagnóstico de fila e eventos terminais
```sql
-- Visão geral por status
SELECT status, COUNT(*) AS total
FROM fila_evento_pedido
GROUP BY status
ORDER BY status;

-- Eventos que esgotaram tentativas (estado terminal FALHOU)
SELECT id_evento, evento_id, fk_pedido_id_pedidos, tentativas, max_tentativas, falhou_em, ultimo_erro
FROM fila_evento_pedido
WHERE status = 'FALHOU'
ORDER BY falhou_em DESC;

-- Eventos atualmente reservados (verificar locks próximos ou além do vencimento)
SELECT id_evento, evento_id, reservado_por, reservado_em, lock_expira_em
FROM fila_evento_pedido
WHERE status = 'PROCESSANDO'
ORDER BY lock_expira_em ASC;
```

### Recuperação de falhas
- **Queda ou reinício abrupto de worker:** recuperação automática no ciclo seguinte de qualquer worker ativo (`recuperarEventosExpirados()`). Após `lock_expira_em <= clock_timestamp()::timestamp`, eventos com `tentativas < max_tentativas` voltam para `PENDENTE` e são reprocessados; eventos que já atingiram `max_tentativas` vão para `FALHOU`.
- **Reprocessamento manual de evento em `FALHOU` (após corrigir a causa raiz):**
  ```sql
  UPDATE fila_evento_pedido
  SET
    status = 'PENDENTE',
    tentativas = 0,
    disponivel_em = NOW(),
    falhou_em = NULL,
    ultimo_erro = NULL,
    reservado_por = NULL,
    reservado_em = NULL,
    lock_expira_em = NULL,
    atualizado_em = NOW()
  WHERE evento_id = 'pedido.criado:501'
    AND status = 'FALHOU';
  ```
  Graças à chave única `uq_notificacao_pedido_evento_destinatario`, reprocessar manualmente um evento já parcialmente ou totalmente notificado não gera notificações duplicadas.

---

## 7. Roteiro de Validação

### 7.1. Build, tipos e testes automatizados
```bash
cd backend/app
npx prisma generate
npm run build
npx tsc -p tests/tsconfig.json --noEmit
npm run test:unit -- tests/eventos-pedido.unit.test.ts
npx jest --runInBand tests/fila-eventos-pedido.test.ts tests/pedidos.test.ts
npm test
```

### 7.2. Validação em processos separados (API + Worker no mesmo banco descartável)
1. Subir a API (`PORT=4099 node dist/index.js`) com o worker **desligado** contra banco descartável já migrado.
2. Realizar `POST /pedidos/checkout` → confirmar `201 Created`, reserva de estoque e evento `PENDENTE` em `fila_evento_pedido` (com `0` linhas em `notificacao_pedido`).
3. Subir o worker em processo separado (`node dist/worker.js`) contra o mesmo banco → observar transição `PENDENTE` → `CONCLUIDO`.
4. Consultar `GET /pedidos/:id/notificacoes` com o token do comprador (`200`), do artesão (`200`), de um terceiro (`403`), sem token (`401`) e para pedido inexistente (`404`).

### 7.3. Validação da migração (banco vazio, upgrade legado e reaplicação)
Coberta automaticamente no último teste de `tests/fila-eventos-pedido.test.ts` e reproduzível via `psql`:
1. Criar banco vazio e aplicar `01`, `02`, `04`, `07`, `08`, `11`, `13_fila_eventos_pedido.sql` (e `12_indices_desempenho_consultas.sql` no cenário combinado com `#50`).
2. Reaplicar `13_fila_eventos_pedido.sql` → confirmar idempotência sem erros.
3. Simular tabela legada com registros `canal IN ('smtp', 'log')` e `status = 'ENVIADA'`, aplicar `13_fila_eventos_pedido.sql` → confirmar preservação dos registros, conversão para `IN_APP`/`DISPONIVEL`, restabelecimento dos `CHECK`s e nova reaplicação verde.
