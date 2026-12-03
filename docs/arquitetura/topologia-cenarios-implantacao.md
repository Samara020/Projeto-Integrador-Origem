# Topologia, cenários de escala e implantação — Origem

**Revisado em:** 03/12/2026  
**Objetivo:** propor a topologia de rede e a evolução de implantação do marketplace a
partir do fluxo real de compra, estoque e entrega. Os cenários e custos são estimativas
de planejamento, não capacidade medida nem SLA contratado.

## 1. Escopo e estado atual

O sistema real usa o frontend Next.js, a API Node/Express, PostgreSQL, a fila durável
de eventos de pedido e seu worker, além do módulo Python de recomendações. O backend
também pode iniciar o motor AED oficial em C++ como processo local JSON Lines. O
PostgreSQL permanece a fonte de verdade de catálogo, estoque, checkout e pedidos;
o estado do motor AED é volátil. A aplicação .NET de concorrência é uma demonstração
separada, não faz parte do checkout de produção.

Fornecedores/cooperativas e artesãos fazem a coleta de insumos e a produção fora do
marketplace. O artesão atualiza catálogo e estoque pelo painel. A expedição física
ocorre com a transportadora; o código de rastreio é informado no painel. Integrações
automáticas com ERP de fornecedores, gateway de pagamento e API/webhook de
transportadoras não são presumidas por esta proposta. O checkout e o estado de pedido
persistidos no PostgreSQL são os fluxos efetivamente implementados.

O `compose.yaml` atual é para desenvolvimento e validação local: contém PostgreSQL
containerizado, seed local e configuração HTTP de `localhost`. A CD implementada por
`deploy.yml` publica imagens e implanta por SSH em um host Docker Compose configurado
(primeiro cenário). A implantação de alta disponibilidade nos cenários 2 e 3 exige
mover o destino do workflow para balanceador/múltiplos nós ou Kubernetes; o workflow
SSH de host único não fornece auto-scaling nem deploy sem interrupção.

## 2. Topologia orientada ao negócio

```mermaid
flowchart LR
    subgraph ORIGEM["Origem dos insumos e produção · fora da plataforma"]
        COOP["Cooperativas e fornecedores"]
        ART["Artesãos / ateliês"]
        COOP -->|"Compra e coleta de insumos\nprocesso operacional externo"| ART
        ART -->|"Produção artesanal e separação\nprocesso físico"| ARTESAO
    end

    subgraph CLIENTES["Acesso de compradores e artesãos"]
        ARTESAO["Artesão\ncelular / navegador"]
        COMPRADOR["Comprador\nnavegador"]
        ADMIN["Administrador"]
    end

    subgraph BORDA["Zona de borda pública"]
        DNS["DNS + CDN/WAF\npropostos"]
        TLS["Proxy / Load Balancer\nTLS 1.2+"]
    end

    subgraph APP["Zona privada de aplicação · VPC / rede Docker"]
        FRONT["Frontend Next.js\nSSR + painel"]
        API["API Node / Express\nJWT + regras de domínio"]
        AED["Motor AED C++17\nprocesso filho local"]
        IA["Recomendações\nPython / BentoML"]
        WORKER["Worker de pedidos\nleases + tentativas"]
        TELEMETRIA["Telemetria\nCPU / memória / fila / probes"]
    end

    subgraph DADOS["Zona restrita de dados"]
        DB[("PostgreSQL gerenciado\ncatálogo, estoque, pedidos e fila")]
        OBJ[("Object Storage\nimagens e mídia")]
    end

    subgraph LOGISTICA["Expedição e entrega"]
        TRANSP["Transportadora\nserviço externo"]
        ENTREGA["Comprador recebe\ncódigo de rastreio"]
    end

    subgraph OBS["Operação"]
        PAINEL["Painel admin\nmonitoramento"]
        METRICAS["Métricas, logs e alertas\nretenção persistente (alvo)"]
    end

    ARTESAO -->|"HTTPS · JSON\natualiza peça e saldo"| DNS
    COMPRADOR -->|"HTTPS · JSON\ncatálogo, carrinho e checkout"| DNS
    ADMIN -->|"HTTPS · JWT\npainel e telemetria"| DNS
    DNS -->|"HTTPS"| TLS
    TLS --> FRONT
    FRONT -->|"HTTPS/JSON + Bearer JWT"| API
    API -->|"TCP PostgreSQL + TLS\ntransação / FOR UPDATE"| DB
    DB -->|"fila_evento_pedido\ncommit transacional"| WORKER
    WORKER -->|"polling SQL / lease\nSKIP LOCKED"| DB
    API -->|"HTTP interno · JSON\nX-API-Key · timeout"| IA
    API -->|"IPC local\nstdin/stdout · JSON Lines"| AED
    FRONT -.->|"Upload assinado futuro\nHTTPS"| OBJ
    TELEMETRIA -->|"GET /readyz"| IA
    TELEMETRIA -->|"saúde e contagem da fila"| DB
    PAINEL -->|"polling HTTPS a cada 15 s"| API
    TELEMETRIA -.->|"métricas e alertas\narmazenamento externo futuro"| METRICAS
    API -.->|"API/webhook futuro\nTLS + assinatura"| TRANSP
    TRANSP -->|"entrega física"| ENTREGA
    ARTESAO -->|"registra expedição e código\nno painel atual"| FRONT
    ENTREGA --> COMPRADOR

    classDef atores fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef app fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef dados fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef externo fill:#f3f4f6,stroke:#6b7280,color:#374151
    class COMPRADOR,ADMIN,ARTESAO,COOP,ART,TRANSP,ENTREGA atores
    class FRONT,API,AED,IA,WORKER,TELEMETRIA,TLS,DNS,PAINEL,METRICAS app
    class DB,FILA,OBJ,ESTOQUE dados
```

O diagrama separa o fluxo real das etapas físicas externas e das integrações futuras.
CDN/WAF, storage de imagens externo, réplicas PostgreSQL e observabilidade persistente
são componentes-alvo de implantação, não uma afirmação de que já estejam provisionados.
O endpoint de telemetria atual mantém até 30 resultados de benchmark em memória por
instância; alta disponibilidade requer persistir/scrapear as métricas em serviço
externo antes de escalar réplicas.

## 3. Requisitos de rede derivados do negócio

Os valores abaixo são metas iniciais para validação em carga no Brasil. Não são
garantias do provedor nem resultado inferido do benchmark local de `/health` e
`/readyz` (que mediu apenas comunicação dentro do ambiente de execução).

| Fluxo de negócio | Disponibilidade alvo | Latência alvo | Banda de referência | Jitter e perda toleráveis | Resiliência necessária |
|---|---|---|---|---|---|
| Vitrine, busca e mídia do catálogo | 99,5% no cenário baixo; 99,9% nos cenários 2–3 | API de leitura P95 ≤ 300 ms; TTFB de página P95 ≤ 800 ms | ≥ 100 Mbps agregados por nó de aplicação; imagens servidas por CDN | Jitter API P95 ≤ 50 ms; falhas HTTP < 0,5% em janela de 5 min | Cache de conteúdo público, timeout curto, retry apenas em leitura idempotente |
| Artesão atualiza peça e estoque por rede móvel | 99,5% mensal como objetivo inicial | Escrita P95 ≤ 500 ms no serviço | Cliente: 1 Mbps down / 256 Kbps up para payloads compactos; imagem enviada separadamente | Tolerar jitter móvel até 150 ms; perda IP intermitente não deve corromper saldo | Feedback de confirmação, reconexão e retry limitado com chave idempotente; sem modo offline confiável até esse fluxo existir |
| Checkout e disputa concorrente de estoque | 99,9% nos cenários 2–3; 99,5% no cenário 1 | API de checkout P95 ≤ 800 ms, sem contar gateway externo futuro | ≥ 100 Mbps por nó; tráfego transacional pequeno e priorizado sobre mídia | Falhas HTTP < 0,1% em janela de 5 min; jitter intra-zona P95 ≤ 30 ms | TLS, transação/lock no PostgreSQL, idempotência, timeout explícito; não repetir pagamento/baixa sem chave idempotente |
| Eventos de pedido e worker | Disponibilidade da fila igual à do PostgreSQL | Atraso P95 do evento ≤ 60 s; alerta se evento mais antigo ultrapassar o limite | Pouca banda contínua, conexão privada estável API↔DB | Retry com backoff e lease; indisponibilidade curta do worker não pode descartar evento | Fila durável, claim atômico, tentativas limitadas, dead-letter/alerta; o tamanho e idade da fila devem ser medidos |
| Telemetria administrativa | 99,5% inicial; 99,9% com réplicas | Polling 15 s; endpoint P95 ≤ 1 s | < 1 Mbps por operador; não competir com checkout | Jitter não crítico, mas perda de coleta deve ser visível e não inventar zero | Histórico persistente externo, timestamps, retenção e alertas fora do processo |
| Expedição e consulta de rastreio | Acompanhamento disponível 99,5% | Atualização administrativa P95 ≤ 1 s; atualização externa depende da transportadora | Payload de código/status pequeno | Sem exigência de jitter de tempo real; falha externa não pode apagar o pedido | Estado de expedição persistido e retry idempotente quando houver API; hoje o código é informado pelo painel |

### Segurança e limites de rede

- Todo acesso público deve usar HTTPS com TLS 1.2 ou superior, certificados renováveis,
  redirecionamento HTTP→HTTPS e HSTS após validação do domínio.
- PostgreSQL não deve ter endereço público aberto. Permitir conexões apenas da rede de
  aplicação, exigir TLS (`sslmode=require` ou opção equivalente do provedor) e aplicar
  allowlist de IP/firewall.
- A API Express é a única fronteira de negócio. JWT/RBAC protege painel e telemetria;
  segredos ficam no secret store do host/GitHub, nunca em imagem ou repositório.
- `AED_CLI` usa IPC local, não uma porta de rede. O módulo IA e o worker devem ficar em
  sub-rede/rede privada; a chave de API não deve ser enviada ao navegador.
- A métrica `perdaPercentual` do benchmark é de **requisições HTTP falhas** e não mede
  perda de pacotes IP. Metas de falha HTTP e perda IP devem ser observadas
  separadamente.
- CDN deve cachear imagens e conteúdo público versionado, nunca checkout, carrinho,
  dados pessoais ou respostas autenticadas.

**Lacunas operacionais identificadas:** o painel atual guarda histórico em memória e
conta estados da fila, mas não exporta métricas para TSDB nem informa idade do evento
mais antigo. Para cumprir os SLOs de múltiplas réplicas, exportar métricas/logs para
monitoramento persistente e acrescentar `queue_oldest_age_seconds`; implementar retry
com idempotência no fluxo de atualização móvel antes de prometer sincronização offline.

## 4. Cenários de uso e dimensionamento

As cargas são hipóteses para orientar testes de capacidade, não projeções comerciais.
`MAU` significa usuários ativos mensais; `req/dia` inclui chamadas HTTP agregadas, não
usuários únicos.

| Cenário | Premissa de uso | Computação e concorrência | PostgreSQL | Cache, CDN e armazenamento | Observabilidade e resiliência |
|---|---|---|---|---|---|
| **1 — Baixo uso** | Até 5 mil MAU, pico de 25 checkouts concorrentes, até 100 mil req/dia | 1 Droplet 2 vCPU/4 GiB para frontend, API, IA e 1 worker; motor C++ junto à API | Cluster gerenciado 1 GiB single-node, 10 GiB inicial; backup do provedor | Spaces/CDN 250 GiB de mídia e 1 TiB de saída; cache de leitura local, sem cache distribuído | Métricas do provedor gratuitas, healthchecks Docker e alertas básicos; ponto único de aplicação e banco sem HA |
| **2 — Moderado** | Até 50 mil MAU, pico de 250 checkouts concorrentes, até 1 milhão req/dia | 2 nós de aplicação 2 vCPU/4 GiB atrás de balanceador; 2–4 consumidores de pedidos distribuídos; IA escalada separadamente | PostgreSQL 2 GiB com primário e standby HA; conexão privada | Spaces/CDN para mídia; Valkey gerenciado 1 GiB como cache de leitura não autoritativo | Métricas e alertas do provedor; logs agregados básicos; backup restaurável e failover gerenciado |
| **3 — Alto uso** | Até 250 mil MAU, pico de 1.500 checkouts concorrentes, até 10 milhões req/dia | DOKS com 3 nós de aplicação 4 vCPU/8 GiB e 2 nós worker 2 vCPU/4 GiB; HPA de API/IA e 2–6 réplicas worker | PostgreSQL Advanced 8 GiB, primário + standby HA + réplica somente leitura; pool de conexões e PITR | Spaces/CDN para imagens; Valkey gerenciado 2 GiB com HA para cache de leitura e invalidação explícita | Control plane DOKS HA, métricas/logs/APM centralizados, SLO e on-call; teste de failover e restauração |

O PostgreSQL continua sendo a autoridade para estoque e checkout nos três cenários.
Réplicas de leitura não atendem confirmação de saldo, decisão de compra ou operações
que exigem leitura após escrita. O worker consome a fila durável existente por lease;
quantidade de réplicas deve ser limitada por medições de conexões, CPU e atraso, não
apenas por número de pods. Cache é para leitura pública; nunca usar cache como
autoridade do estoque.

### Estimativa mensal de infraestrutura

Estimativa em **USD/mês**, convertida para **BRL** pela cotação indicativa
`US$ 1 = R$ 5,6087` consultada em 03/12/2026. A conversão não inclui IOF, spread
cambial, tributos locais ou variação do câmbio. Referência de preços: planos
DigitalOcean publicados em dezembro de 2026; valores podem mudar por região e edição.

| Recurso mensal | Baixo | Moderado | Alto |
|---|---:|---:|---:|
| Compute: 1× 4 GiB/2 vCPU; 2× 4 GiB; 3× 8 GiB + 2× 4 GiB | $24,00 | $48,00 | $192,00 |
| PostgreSQL: 1 GiB single; 2 GiB primary + standby; Advanced 8 GiB primary + standby + read-only | $15,15 | $60,90 | $390,00 |
| Cache Valkey: local; 1 GiB single; 2 GiB primary + standby | $0,00 | $15,00 | $60,00 |
| Load Balancer / DOKS control plane HA | $0,00 | $12,00 | $52,00 |
| Object storage + CDN de mídia (Spaces) | $5,00 | $5,00 | $5,00 |
| Monitoramento: métricas/alertas do provedor; reserva de logs e APM no alto | $0,00 | $0,00 | $30,00 |
| **Total estimado** | **$44,15** | **$140,90** | **$729,00** |
| **Total estimado em BRL** | **R$ 247,62** | **R$ 790,27** | **R$ 4.088,74** |

Premissas da tabela: Droplets Basic 4 GiB/2 vCPU a $24 e 8 GiB/4 vCPU a $48;
PostgreSQL Standard 1 GiB a $15,15 e 2 GiB a $30,45 por nó (HA = dois nós);
PostgreSQL Advanced 8 GiB a partir de $130 por nó (três nós no alto); Load Balancer
$12; Valkey single-node 1 GiB a partir de $15 e HA 2 GiB com dois nós a partir de
$30 por nó; DOKS control plane padrão sem custo e HA adicional $40; Spaces $5 com
250 GiB de armazenamento e 1 TiB de transferência. Métricas/alertas básicos do
provedor são gratuitos; logs moderados usam armazenamento no compute já incluído.
Os $30 do cenário alto são uma **reserva estimada**, não cotação de produto.
O registry GHCR do workflow não foi somado; custos/limites de armazenamento e
transferência de pacotes dependem do plano GitHub e devem ser conferidos antes de
publicar imagens privadas em volume.

Valkey é uma expansão proposta, não está conectado ao backend atual. Os valores de
cache dos cenários moderado/alto só devem ser contratados quando a integração e a
política de invalidação forem implementadas; perder cache não pode afetar consistência
nem disponibilidade do estoque.

Não incluídos: domínio/registrador, gateway de pagamento, SMS/e-mail transacional,
suporte premium, tráfego acima das franquias, backups/exportação fora das franquias,
impostos e ambiente de homologação. O plano baixo é uma validação regional, não uma
promessa de alta disponibilidade. Verifique a fatura real e faça teste de carga antes
de contratar ou escalar.

**Fontes de preço e câmbio (consultadas em 03/12/2026):**

- [DigitalOcean Droplets](https://www.digitalocean.com/pricing/droplets)
- [DigitalOcean Managed Databases](https://www.digitalocean.com/pricing/managed-databases)
- [PostgreSQL: preços de nós, HA e réplicas](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/)
- [Valkey: preços de nós e HA](https://docs.digitalocean.com/products/databases/valkey/details/pricing/)
- [DigitalOcean Load Balancers](https://www.digitalocean.com/pricing/load-balancers)
- [DigitalOcean Kubernetes: preço do control plane](https://docs.digitalocean.com/products/kubernetes/details/pricing/)
- [DigitalOcean Spaces](https://www.digitalocean.com/pricing/spaces-object-storage)
- [DigitalOcean Monitoring](https://docs.digitalocean.com/products/monitoring/details/pricing/)
- [USD/BRL em 03/12/2026](https://tradingeconomics.com/brazil/currency)

## 5. Implantação inicial e CI/CD

### Pipeline existente e mudança

O workflow [testes-merge.yml](../../.github/workflows/testes-merge.yml) executa a
regressão completa no push da `main`, constrói as imagens e roda smoke tests. O novo
[deploy.yml](../../.github/workflows/deploy.yml) só é acionado após o workflow de testes
da `main` concluir com sucesso e o evento ser um push. Quando `ORIGEM_DEPLOY_ENABLED`
é `true`, publica imagens com tag do SHA do commit no GHCR para backend (inclui `aed_cli`), IA e
frontend. Em seguida envia o Compose de produção a `/srv/origem` por SSH, puxa as
imagens com o SHA da execução, atualiza os containers e verifica healthchecks de API e
frontend. Falha de saúde restaura o SHA anterior; sem versão anterior, remove somente
os containers da implantação inicial incompleta.

O [compose.deploy.yaml](../../compose.deploy.yaml) usa PostgreSQL gerenciado externo,
mantém serviços sem porta pública exceto bindings de loopback para o proxy local, e
desativa `AUTO_SETUP_DB`. Não execute `prisma db push` em produção. O host deve ter
Docker Engine/Compose v2, `curl`, proxy reverso TLS em 80/443 e o arquivo `/srv/origem/.env`
preparado fora do repositório. O proxy encaminha o domínio público para
`127.0.0.1:3000` (site) e `127.0.0.1:4000` (API); serviço IA/worker/DB não ficam
expostos à internet.

Se a integração Git da Vercel ainda publicar o frontend em produção, desative esse
deploy automático ou limite-o a previews antes de habilitar esta CD; deve existir uma
única autoridade de release para frontend e API.

### Configuração no GitHub

Habilite **Actions → Variables**:

| Variável | Valor/uso |
|---|---|
| `ORIGEM_DEPLOY_ENABLED` | `true` para habilitar publicação e deploy automáticos; manter ausente/`false` até preparar o host |
| `ORIGEM_SITE_URL` | URL HTTPS pública do frontend, gravada no bundle Next.js |
| `ORIGEM_API_URL` | URL HTTPS pública da API, gravada no bundle Next.js |
| `ORIGEM_CONCORRENCIA_API_URL` | URL pública da demonstração .NET, se implantada; variável opcional |

Habilite **Actions → Secrets**:

| Segredo | Conteúdo |
|---|---|
| `ORIGEM_DEPLOY_HOST` | Host DNS ou IP do servidor de implantação |
| `ORIGEM_DEPLOY_USER` | Usuário SSH com acesso restrito e permissão Docker |
| `ORIGEM_DEPLOY_SSH_KEY` | Chave privada exclusiva do deploy, sem passphrase interativa |
| `ORIGEM_DEPLOY_KNOWN_HOSTS` | Linha(s) `known_hosts` conferidas por canal confiável; não usar `ssh-keyscan` sem validação durante o deploy |
| `GHCR_READ_USERNAME` | Usuário/conta proprietária do token de leitura do registry |
| `GHCR_READ_TOKEN` | PAT/credencial com `read:packages` para o host baixar imagens privadas |

`GITHUB_TOKEN` é gerado pelo GitHub Actions e recebe `packages: write` apenas no job de
publicação. Não crie secret com esse nome. A credencial do host precisa apenas de
leitura de pacotes.

No host, crie `/srv/origem/.env` com permissão `0600` para o usuário de deploy e, no
mínimo, `DATABASE_URL` (TLS/rede privada), `JWT_SECRET` forte e aleatório,
`ORIGEM_CORS_ORIGIN` com a origem exata do site e `RECOMENDACAO_API_KEY`. Acrescente
os parâmetros `FILA_PEDIDOS_*` apenas se for alterar os defaults. Não inclua esse
arquivo no Git nem em artefatos da pipeline.

O deploy automático está **opt-in** e não foi executado a partir deste ambiente,
pois não há host cloud, DNS e credenciais de produção configurados. O Compose de
produção e os scripts foram validados localmente; o provisionamento real exige os
valores acima.

## 6. Plano de migração e contingência

### Gatilhos de escala

Avalie em janelas de 15 minutos de pico, com ao menos três janelas consecutivas para
evitar escalar por ruído. Os limites são gatilhos iniciais a recalibrar por teste de
carga:

| Transição | Gatilhos de entrada | Ação |
|---|---|---|
| **Baixo → Moderado** | CPU > 65% sustentada; API de leitura P95 > 300 ms ou checkout P95 > 800 ms; eventos pendentes > 500 ou evento mais antigo > 60 s; conexões PostgreSQL > 70% do limite | Adicionar segundo nó, balanceador, PostgreSQL HA, separar/replicar worker e centralizar logs |
| **Moderado → Alto** | CPU > 70% com 2 nós; API P95 > 500 ms ou checkout P95 > 1 s; fila > 5.000 ou idade > 120 s; atraso de réplica > 2 s, pool saturado ou failover excedendo o objetivo | Migrar serviços stateless para DOKS, autoscaling por CPU/concorrência, worker pool dedicado, PostgreSQL Advanced com réplica e observabilidade com retenção |

Os indicadores CPU e P95 já podem ser coletados na aplicação/provedor; a fila atual
expõe contagens, mas não idade do item mais antigo, e o painel guarda histórico em
memória. Antes de usar o gatilho de idade, expor a idade/lag no endpoint e armazenar
séries fora da instância. Não subir de cenário sem ensaio de checkout concorrente,
revisão dos limites de conexão Prisma/PostgreSQL e orçamento aprovado.

### Sequência de implantação

1. **Preparar:** provisionar rede privada, regras de firewall, VM, PostgreSQL gerenciado,
   DNS, proxy TLS, storage e alertas; testar backup e restauração. Restringir SSH por
   IP e aceitar tráfego público apenas em 80/443.
2. **Homologar:** apontar um hostname de teste ao proxy, instalar `/srv/origem/.env`,
   criar as tabelas/índices com scripts SQL compatíveis, executar smoke tests de saúde,
   login, catálogo e checkout usando dados de teste.
3. **Liberar produção baixa:** diminuir TTL DNS para 300 s pelo menos 24 h antes,
   colocar site e API atrás do proxy, verificar certificados, CORS e `DATABASE_URL`
   TLS; confirmar backup e executar uma compra sintética idempotente.
4. **Atualizar containers:** a pipeline imutável publica pelo SHA do commit. O host
   baixa esse SHA e atualiza com Docker Compose. O script verifica saúde de API e
   frontend; se falhar, reimplanta a tag anterior e confirma novamente os probes.
5. **Expandir para moderado:** subir segunda instância e balanceador antes de apontar
   DNS; exercitar sticky-free sessions, conexão DB, fila concorrente e desligamento de
   um nó. JWT é stateless e a fila PostgreSQL compartilhada coordena workers.
6. **Expandir para alto:** portar Compose para manifests/Helm no DOKS, usar readiness e
   liveness probes, HPA e pod disruption budget; só então mudar o destino de `deploy.yml`
   para o cluster. Habilitar HA do control plane, réplica PostgreSQL e retenção externa
   de métricas/logs.

### Banco de dados sem downtime

O projeto mantém schema e índices por SQL em `database/sql/`; não adotar `prisma db push`
como mecanismo de produção. Para cada alteração:

1. Snapshot/PITR e teste de restauração para ambiente de homologação; registrar a versão
   do schema e validar conexões/locks.
2. Aplicar **expand** compatível para código antigo e novo (nova coluna nullable,
   tabela ou índice aditivo). Índices grandes devem ser criados `CONCURRENTLY` quando
   suportado pelo SQL e executados fora de transação que o proíba.
3. Implantar a versão que escreve os formatos antigo e novo ou lê ambos; backfill em
   lotes pequenos com limite de carga e validação de contagens.
4. Fazer cutover de leitura/escrita, acompanhar erros, lag, locks e duração de queries.
   Manter versão e schema compatíveis por pelo menos um ciclo de rollback.
5. Só em release posterior remover coluna/caminho antigo (**contract**), após confirmar
   que nenhuma instância antiga continua servindo tráfego.

Mudanças destrutivas não rodam automaticamente no workflow de CD. O script de deploy
de containers pode reverter uma imagem, mas não desfaz migração SQL; cada migração
precisa ter procedimento de rollback/reparo e aprovação operacional próprios.

### DNS e plano de contingência

- Manter nomes estáveis (`www` e `api`) e trocar apenas o destino do proxy/load
  balancer. Antes do primeiro corte, baixar TTL para 300 s; validar HTTPS, CORS,
  healthchecks e fluxo de checkout em hostname temporário.
- Na mudança de cenário, registrar configuração DNS anterior, atualizar o origin,
  monitorar por 30–60 min e manter o host anterior disponível por 24–48 h. Em falha,
  voltar o origin/DNS ao alvo anterior e reimplantar o último SHA saudável.
- Se a versão falhar mas o banco estiver saudável, o pipeline volta o SHA anterior.
  Se houver incompatibilidade de schema, interromper releases e aplicar correção SQL
  aditiva; não apontar para snapshot antigo sem plano de reconciliação de pedidos.
- Em falha de host, provisionar VM substituta a partir de imagem/configuração segura,
  anexar secrets e DNS, puxar o último SHA saudável e validar filas antes de reabrir
  checkout. Restaurar PostgreSQL por PITR apenas em perda/corrupção confirmada, com
  decisão operacional explícita e reconciliação dos pedidos desde o ponto de corte.
- Em migração para multi-réplica, substituir o histórico de telemetria em memória por
  armazenamento externo antes do cutover; benchmark que fica no processo não é
  evidência persistente nem fonte única de alertas.

## 7. Referências internas

- [Arquitetura distribuída](./arquitetura-distribuida.md)
- [Fila assíncrona de pedidos](./fila-assincrona-pedidos.md)
- [Contrato da API](../ContratoDeAPI.md)
- [Metodologia e resultados do benchmark local](../metodologia-benchmark.md)
- [Modelagem oficial AED em C++](../AED_Modelagem_Estruturas_Dados.md)
- [Guia AED e CLI JSON Lines](../../aed/README.md)
- [Workflow de CD](../../.github/workflows/deploy.yml)
- [Script de deploy/rollback por SSH](../../.github/scripts/deploy-compose.sh)
- [Compose de produção](../../compose.deploy.yaml)

