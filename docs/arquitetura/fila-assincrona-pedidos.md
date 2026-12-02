# Fila Durável e Processamento Assíncrono Pós-Pedido (Card #20)

Este documento descreve a arquitetura, o contrato de evento, as garantias de consistência, a inicialização do worker nos ambientes suportados e o roteiro de validação do processamento assíncrono integrado ao fluxo real de pedidos (`POST /pedidos/checkout`).

---

## 1. Trabalho já existente e escolha da tarefa real pós-pedido

### O que já existia no repositório
- **`backend/backend/Origem.Concorrencia/` (.NET 10, `ADR-003`):** demonstração didática isolada na porta `:5000` com `Channel<MensagemPedido>` em memória e `BackgroundService` (`ProcessadorPedidos.cs`) para o produto demonstrativo `prd_201`. Não persiste no PostgreSQL, perde estado ao reiniciar, não faz retry automático e não integra o checkout real.
- **`backend/app/src/routes/demo.routes.ts`:** rota demonstrativa `/demo/compras` no Express usando `Map` em memória e `setTimeout(500ms)`, também desacoplada do checkout real.
- **`backend/app/src/repositories/pedido.repository.ts` (`criarCheckout`):** fluxo transacional real de `POST /pedidos/checkout` no PostgreSQL (trava `FOR UPDATE` no carrinho, baixa atômica de estoque, criação de `endereco_de_entrega`, `pedido`, `item_pedido`, `historico_pedido` e limpeza do carrinho), porém sem disparo de nenhuma tarefa assíncrona pós-pedido.
- **`backend/app/src/lib/email.ts` (`enviarEmail`):** cliente SMTP nativo (sem dependência externa) com timeout de 10 s e fallback seguro para log quando `SMTP_HOST` não está configurado.

### Tarefa real pós-pedido escolhida e justificativa
**Tarefa escolhida:** **Notificação pós-checkout de pedido criado (`pedido.criado`) para o comprador e para os artesãos das lojas envolvidas**, usando `enviarEmail` com registro durável e idempotente na tabela `notificacao_pedido`.

**Justificativa:**
1. **I/O externo fora do caminho crítico HTTP:** o envio SMTP pode levar até 10 s ou falhar temporariamente. Desacoplar essa tarefa mantém `POST /pedidos/checkout` rápido, atômico e resiliente — uma indisponibilidade de e-mail não impede nem reverte uma venda válida.
2. **Contrato HTTP intacto:** preserva integralmente o contrato de `POST /pedidos/checkout` em `docs/ContratoDeAPI.md` (seção 2.6).
3. **Sem novas bibliotecas nem novo broker externo:** reaproveita o PostgreSQL 17 (`ADR-001`, `ADR-005`, `ADR-009`) como fila durável (*Transactional Outbox*) e o cliente nativo `src/lib/email.ts`.
4. **Idempotência e auditabilidade reais:** cada destinatário notificado fica registrado em `notificacao_pedido` com chave única `(evento_id, destinatario_tipo, destinatario_email)`, evitando reenvios duplicados em replays ou recuperação após falha.

---

## 2. Contrato do Evento, Payload Mínimo e Identificador Estável

Definido em `backend/app/src/services/eventos-pedido.contract.ts`:

- **Tipo de evento (`tipo_evento`):** `pedido.criado`
- **Versão do payload (`versao_payload`):** `1`
- **Identificador estável (`evento_id`):** determinístico por pedido no formato `pedido.criado:<pedidoId>` (ex.: `pedido.criado:501`), protegido por `UNIQUE (evento_id)` (`uq_fila_evento_pedido_evento_id`).
- **Payload mínimo (JSONB, sem PII sensível):**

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

> **Privacidade e consistência:** CPF, logradouro, e-mail e senhas **não** entram no payload da fila. No momento do consumo, o worker consulta os dados atuais do pedido, comprador e lojas diretamente no PostgreSQL a partir do `pedidoId`.

---

## 3. Arquitetura: Produtor Atômico (Transactional Outbox) + Consumidor Concorrente

```mermaid
flowchart LR
    CLIENT["Comprador (POST /pedidos/checkout)"]
    API["Backend Express\npedido.repository.ts"]
    TX["Transacao ACID PostgreSQL\npedido + itens + estoque + fila_evento_pedido"]
    QUEUE[("fila_evento_pedido\nPostgreSQL Outbox")]
    WORKER["Worker Dedicado\nsrc/worker.ts\nFOR UPDATE SKIP LOCKED"]
    NOTIF[("notificacao_pedido\nIdempotencia de entrega")]
    SMTP["SMTP / Fallback Log\nsrc/lib/email.ts"]

    CLIENT -->|"HTTP 201 Created"| API
    API --> TX
    TX -->|"Commit atomico"| QUEUE
    WORKER -->|"1. Recupera locks expirados\n2. Claim SKIP LOCKED"| QUEUE
    WORKER -->|"3. Verifica entrega previa"| NOTIF
    WORKER -->|"4. Envia notificacao"| SMTP
    WORKER -->|"5. Registra entrega idempotente"| NOTIF
    WORKER -->|"6. CONCLUIDO / retry / FALHOU"| QUEUE
```

### Garantias implementadas

| Garantia | Mecanismo implementado | Onde está no código |
|---|---|---|
| **Atomicidade produtor ↔ pedido** | `filaEventoPedidoRepository.enfileirarEvento(evento, tx)` roda na mesma `prisma.$transaction` de `pedidoRepository.criarCheckout`. Rollback de estoque/validação desfaz o evento; commit garante ambos gravados. | `backend/app/src/repositories/pedido.repository.ts` |
| **Fila durável** | Tabela `fila_evento_pedido` no PostgreSQL com constraints `PK`, `FK`, `UNIQUE (evento_id)`, `CHECK` de status/contadores e índices para consumo e recuperação. | `database/sql/12_fila_eventos_pedido.sql` e `backend/app/prisma/migrations/20261202120000_fila_eventos_pedido/migration.sql` |
| **Concorrência segura** | Claim atômico com `SELECT ... FOR UPDATE SKIP LOCKED` + `UPDATE ... RETURNING`, permitindo múltiplos workers paralelos sem disputar o mesmo evento. | `backend/app/src/repositories/fila-evento-pedido.repository.ts` (`reivindicarProximoLote`) |
| **Fencing token** | `marcarConcluido` e `registrarFalha` exigem `WHERE status = 'PROCESSANDO' AND reservado_por = workerId`, impedindo sobrescrita por um worker lento cujo lease já expirou. | `backend/app/src/repositories/fila-evento-pedido.repository.ts` |
| **Idempotência dupla** | (1) Publicação: `UNIQUE (evento_id)` + `ON CONFLICT DO NOTHING`. (2) Consumo: `notificacao_pedido` com `UNIQUE (evento_id, destinatario_tipo, destinatario_email)` consultada antes do envio e inserida com `ON CONFLICT DO NOTHING`. | `fila-evento-pedido.repository.ts` e `processador-eventos-pedido.service.ts` |
| **Repetição limitada e backoff** | Até `max_tentativas` (padrão `3`, configurável via `FILA_PEDIDOS_MAX_TENTATIVAS`). Falha transitória reagenda para `PENDENTE` com backoff exponencial `min(base * 2^(tentativa - 1), teto)`. Ao esgotar tentativas, marca estado terminal `FALHOU` com `falhou_em` e `ultimo_erro`. | `eventos-pedido.contract.ts`, `fila-evento-pedido.repository.ts`, `processador-eventos-pedido.service.ts` |
| **Recuperação após queda/reinício** | Antes de cada ciclo, `recuperarEventosExpirados()` identifica eventos presos em `PROCESSANDO` com `lock_expira_em <= NOW()`: devolve para `PENDENTE` se `tentativas < max_tentativas`, ou marca `FALHOU` se já atingiu o limite. | `fila-evento-pedido.repository.ts` (`recuperarEventosExpirados`) |
| **Observabilidade de status/erro** | Cada evento persiste `status` (`PENDENTE`, `PROCESSANDO`, `CONCLUIDO`, `FALHOU`), `tentativas`, `max_tentativas`, `reservado_por`, `lock_expira_em`, `disponivel_em`, `processado_em`, `falhou_em`, `ultimo_erro` e `resultado_resumo`. | `fila_evento_pedido` |

### Migração própria (sem disputa com PR #50)
- Script SQL idempotente próprio: `database/sql/12_fila_eventos_pedido.sql` (sequência posterior à `11_regras_integridade_complementares.sql` do PR #50, sem editar migrações anteriores).
- Migração Prisma própria: `backend/app/prisma/migrations/20261202120000_fila_eventos_pedido/migration.sql`.
- Modelos adicionados ao `backend/app/prisma/schema.prisma`: `FilaEventoPedido` e `NotificacaoPedido`.
- Registrada em `backend/app/src/lib/setup-db.ts` e `backend/app/tests/setup.ts`.

---

## 4. Inicialização do Worker nos Ambientes Suportados

### Variáveis de ambiente (`backend/app/.env.example`)
| Variável | Descrição | Padrão |
|---|---|---|
| `FILA_PEDIDOS_INTERVALO_MS` | Intervalo entre ciclos ociosos de polling (ms) | `2000` |
| `FILA_PEDIDOS_LOTE` | Máximo de eventos reivindicados por ciclo | `5` |
| `FILA_PEDIDOS_LEASE_MS` | Duração do lock (`lock_expira_em`) antes de recuperação (ms) | `30000` |
| `FILA_PEDIDOS_MAX_TENTATIVAS` | Limite máximo de tentativas por evento | `3` |
| `FILA_PEDIDOS_BACKOFF_BASE_MS` | Base do backoff exponencial após falha (ms) | `2000` |
| `FILA_PEDIDOS_BACKOFF_TETO_MS` | Limite superior do backoff entre tentativas (ms) | `60000` |

### Ambiente 1 — Desenvolvimento local (Node.js)
1. Prepare o Prisma Client e as migrações em `backend/app/`:
   ```bash
   cd backend/app
   npx prisma generate
   npm run prisma:migrate:deploy
   ```
2. Suba a API em um terminal:
   ```bash
   npm run dev
   ```
3. Suba o worker dedicado em outro terminal:
   ```bash
   npm run worker:dev
   ```
   Ou, em modo compilado:
   ```bash
   npm run build
   npm run worker
   ```

### Ambiente 2 — Docker Compose (ambiente completo suportado)
O serviço `worker-pedidos` está declarado no `compose.yaml` usando a mesma imagem do backend (`backend/app/Dockerfile`, `target: runtime`) com `command: ["node", "dist/worker.js"]`, aguardando `postgres` e `backend` ficarem saudáveis (`service_healthy`):

```bash
docker compose up --build -d postgres backend worker-pedidos
docker compose logs -f worker-pedidos
```

### Limitação em ambiente serverless (Vercel)
Em `vercel.json` / `Dockerfile.vercel`, o backend executa como serviço HTTP orientado a requisições. Um loop contínuo em segundo plano não é garantido em runtimes serverless/efêmeros; portanto, o ambiente suportado para execução contínua do worker é **Docker Compose (`worker-pedidos`) ou processo Node dedicado (`npm run worker`)** conectado ao mesmo PostgreSQL.

---

## 5. Roteiro de Validação

### Testes automatizados
```bash
cd backend/app
npx prisma generate
npm run build
npm run test:unit -- tests/eventos-pedido.unit.test.ts
npx jest --runInBand tests/fila-eventos-pedido.test.ts
npm test
```

Cenários cobertos em `backend/app/tests/fila-eventos-pedido.test.ts`:
1. **Envio por pedido real (`POST /pedidos/checkout`)** gravando `pedido.criado:<pedidoId>` atomicamente com payload mínimo.
2. **Rollback atômico** em checkout com estoque insuficiente (`409`) sem deixar eventos órfãos.
3. **Consumo real** enviando notificações para comprador e artesão e gravando `CONCLUIDO` + `notificacao_pedido`.
4. **Falha transitória + backoff + retry** com conclusão na tentativa seguinte.
5. **Repetição limitada** levando ao estado terminal `FALHOU` com erro registrado e sem loop infinito.
6. **Queda/reinício de worker** com expiração de lease, recuperação automática pelo novo worker e bloqueio por fencing token do worker antigo.
7. **Concorrência segura** com 3 workers simultâneos via `FOR UPDATE SKIP LOCKED` sem duplicação.
8. **Duplicata** tanto na publicação (`ON CONFLICT DO NOTHING`) quanto na reentrega no consumo (`notificacao_pedido`).
9. **Ciclo de vida do `WorkerFilaPedidos`** (`iniciar`, `executarAgora`, `parar`).
