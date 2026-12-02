# Fila Durável e Processamento Assíncrono Pós-Pedido (Card #20)

Este documento descreve a arquitetura, o contrato de evento, as garantias efetivas de consistência e idempotência, a inicialização do worker nos ambientes suportados e o roteiro de validação do processamento assíncrono integrado ao fluxo real de pedidos (`POST /pedidos/checkout`).

---

## 1. Trabalho já existente e escolha da tarefa real pós-pedido

### O que já existia no repositório
- **`backend/backend/Origem.Concorrencia/` (.NET 10, `ADR-003`):** demonstração didática isolada na porta `:5000` com `Channel<MensagemPedido>` em memória e `BackgroundService` (`ProcessadorPedidos.cs`) para o produto demonstrativo `prd_201`. Não persiste no PostgreSQL, perde estado ao reiniciar, não faz retry automático e não integra o checkout real.
- **`backend/app/src/routes/demo.routes.ts`:** rota demonstrativa `/demo/compras` no Express usando `Map` em memória e `setTimeout(500ms)`, também desacoplada do checkout real.
- **`backend/app/src/repositories/pedido.repository.ts` (`criarCheckout`):** fluxo transacional real de `POST /pedidos/checkout` no PostgreSQL (trava `FOR UPDATE` no carrinho, baixa atômica de estoque, criação de `endereco_de_entrega`, `pedido`, `item_pedido`, `historico_pedido` e limpeza do carrinho), porém sem disparo de nenhuma tarefa assíncrona pós-pedido.

### Tarefa real pós-pedido escolhida e justificativa
**Tarefa escolhida:** **Geração e persistência assíncrona de notificações de pedido (`IN_APP`) na caixa de notificações do comprador e dos artesãos das lojas envolvidas (`notificacao_pedido`), acessíveis pela API (`GET /notificacoes`, `GET /pedidos/notificacoes` e `GET /pedidos/:id/notificacoes`).**

**Justificativa (incluindo por que não chamar SMTP direto fora de transação):**
1. **Desacoplamento do checkout síncrono:** consolidar os itens por loja/artesão, montar as mensagens personalizadas e persistir a caixa de notificações de todos os envolvidos (inclusive em pedidos multiloja) ocorre fora do caminho crítico HTTP de `POST /pedidos/checkout`, preservando integralmente o contrato da seção 2.6 de `docs/ContratoDeAPI.md`.
2. **Idempotência real sem janela de duplicação externa:** uma chamada SMTP direta antes do registro durável abriria uma janela não-transacional em que uma queda entre o envio externo e o commit (ou dois workers quando o lease vence) dispararia e-mails duplicados. Ao adotar **notificação persistida `IN_APP` com chave única `(evento_id, destinatario_tipo, destinatario_email)` gravada na mesma transação ACID da conclusão do evento**, eliminamos a janela de efeito externo repetido: ou as notificações e o status `CONCLUIDO` confirmam juntos, ou o PostgreSQL desfaz tudo via rollback.
3. **Acessível na aplicação com controle de posse:** compradores e artesãos autenticados consultam apenas suas próprias notificações persistidas em `GET /notificacoes` ou `GET /pedidos/:id/notificacoes` (filtradas por `fk_usuario_id_usuario = req.usuario.id`).
4. **Sem novas bibliotecas nem novo broker externo:** reaproveita o PostgreSQL 17 (`ADR-001`, `ADR-005`, `ADR-009`) como fila durável (*Transactional Outbox*).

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

## 3. Arquitetura e Garantias Efetivas

```mermaid
flowchart LR
    CLIENT["Comprador (POST /pedidos/checkout)"]
    API["Backend Express\npedido.repository.ts"]
    TX_PROD["Transacao ACID Produtor\npedido + itens + estoque + fila_evento_pedido"]
    QUEUE[("fila_evento_pedido\nPostgreSQL Outbox")]
    WORKER["Worker Dedicado\nsrc/worker.ts\nFOR UPDATE SKIP LOCKED"]
    TX_CONS["Transacao ACID Consumidor\n1. Valida lock + lease vigente\n2. INSERT notificacao_pedido ON CONFLICT\n3. UPDATE CONCLUIDO com fencing"]
    NOTIF[("notificacao_pedido\nCanal IN_APP com chave unica")]
    APP["Consulta Autenticada\nGET /notificacoes\nGET /pedidos/:id/notificacoes"]

    CLIENT -->|"HTTP 201 Created"| API
    API --> TX_PROD
    TX_PROD -->|"Commit atomico"| QUEUE
    WORKER -->|"Recupera expirados +\nClaim SKIP LOCKED"| QUEUE
    WORKER --> TX_CONS
    TX_CONS -->|"Commit atomico\n(ou rollback integral)"| NOTIF
    TX_CONS -->|"CONCLUIDO"| QUEUE
    APP -->|"Filtra por usuario autenticado"| NOTIF
```

### Garantias efetivas implementadas

| Garantia | Mecanismo efetivo | Onde está no código |
|---|---|---|
| **Atomicidade produtor ↔ pedido** | `filaEventoPedidoRepository.enfileirarEvento(evento, tx)` roda na mesma `prisma.$transaction` de `pedidoRepository.criarCheckout`. Rollback de estoque/validação desfaz o evento; commit garante ambos gravados. | `backend/app/src/repositories/pedido.repository.ts` |
| **Fila durável** | Tabela `fila_evento_pedido` no PostgreSQL com `PK`, `FK`, `UNIQUE (evento_id)`, `CHECK` de status/contadores e índices para consumo e recuperação. | `database/sql/12_fila_eventos_pedido.sql` e `backend/app/prisma/migrations/20261202120000_fila_eventos_pedido/migration.sql` |
| **Concorrência segura** | Claim atômico com `SELECT ... FOR UPDATE SKIP LOCKED` + `UPDATE ... RETURNING`, permitindo múltiplos workers paralelos sem disputar o mesmo evento. | `backend/app/src/repositories/fila-evento-pedido.repository.ts` (`reivindicarProximoLote`) |
| **Efetivação atômica + fencing de lease (efeito único)** | `efetivarNotificacoesEConcluirEvento` executa em uma única `prisma.$transaction`: (1) `SELECT ... FOR UPDATE` exigindo `status = 'PROCESSANDO' AND reservado_por = workerId AND lock_expira_em > clock_timestamp()::timestamp`; (2) `INSERT INTO notificacao_pedido ... ON CONFLICT DO NOTHING`; (3) `UPDATE fila_evento_pedido SET status = 'CONCLUIDO'` revalidando `reservado_por = workerId AND lock_expira_em > clock_timestamp()::timestamp`. Se o lease vencer antes ou durante a transação, ou ocorrer queda antes do commit, o PostgreSQL executa rollback integral e **nenhum efeito é persistido pelo worker vencido**. | `backend/app/src/repositories/fila-evento-pedido.repository.ts` |
| **Idempotência dupla** | (1) Publicação: `UNIQUE (evento_id)` + `ON CONFLICT DO NOTHING`. (2) Consumo: `notificacao_pedido` com `UNIQUE (evento_id, destinatario_tipo, destinatario_email)` + `ON CONFLICT DO NOTHING`, impedindo duplicidade mesmo em replay forçado. | `fila-evento-pedido.repository.ts` |
| **Repetição limitada e backoff** | Até `max_tentativas` (padrão `3`, configurável via `FILA_PEDIDOS_MAX_TENTATIVAS`). Falha transitória reagenda para `PENDENTE` com backoff exponencial `min(base * 2^(tentativa - 1), teto)`. Ao esgotar tentativas, marca estado terminal `FALHOU` com `falhou_em` e `ultimo_erro`. Também exige lease vigente no `registrarFalha`. | `eventos-pedido.contract.ts`, `fila-evento-pedido.repository.ts`, `processador-eventos-pedido.service.ts` |
| **Recuperação após queda/reinício** | Antes de cada ciclo, `recuperarEventosExpirados()` identifica eventos presos em `PROCESSANDO` com `lock_expira_em <= clock_timestamp()::timestamp`: devolve para `PENDENTE` se `tentativas < max_tentativas`, ou marca `FALHOU` se já atingiu o limite. | `fila-evento-pedido.repository.ts` (`recuperarEventosExpirados`) |
| **Escopo honesto da garantia** | A garantia *exactly-once* de efeito de negócio vale integralmente para a notificação `IN_APP` persistida no mesmo PostgreSQL da fila. Caso futuramente seja adicionado despacho para um provedor externo (ex.: SMTP/WhatsApp), esse despacho deverá ocorrer em estágio separado com chave de idempotência suportada pelo provedor ou tolerância explícita a *at-least-once*. | Arquitetura do consumidor |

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
| `FILA_PEDIDOS_INTERVALO_MS` | Intervalo de polling do worker da fila de pedidos (ms) | `2000` |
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
3. **Consumo real e acesso na aplicação** persistindo notificações `IN_APP` atomicamente e consultando via `GET /notificacoes` e `GET /pedidos/:id/notificacoes` com isolamento de posse (comprador, artesão e terceiro).
4. **Queda na janela crítica (após `INSERT` e antes do commit)** comprovando rollback integral (0 notificações parciais), reagendamento com backoff e conclusão única na tentativa seguinte.
5. **Corrida com lease vencido entre dois consumidores** comprovando que o worker recuperador conclui e o worker vencido é barrado pelo fencing sem duplicar efeitos.
6. **Expiração de lease durante a transação** comprovando rollback automático via `clock_timestamp()::timestamp` (0 notificações gravadas pelo worker vencido) seguido de recuperação limpa por outro worker.
7. **Worker com lease já vencido antes da transação** barrado antes de inserir qualquer notificação.
8. **Repetição limitada** levando ao estado terminal `FALHOU` com erro registrado e sem loop infinito.
9. **Concorrência segura** com 3 workers simultâneos via `FOR UPDATE SKIP LOCKED` sem duplicação.
10. **Duplicata** na publicação (`ON CONFLICT DO NOTHING`) e em replay forçado no consumo.
11. **Ciclo de vida do `WorkerFilaPedidos`** (`iniciar`, `executarAgora`, `parar`).
