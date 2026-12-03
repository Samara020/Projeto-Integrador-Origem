# Projeto Integrador — AED + Infraestrutura de Software (Origem)

Documentação consolidada da integração de **Algoritmos e Estruturas de Dados (AED)** com **Infraestrutura de Software / SO** aplicada ao marketplace **Origem**, incluindo coletor concorrente em 3 níveis, painel administrativo de observabilidade, `scripts/monitor.sh` e deploy gratuito na **AWS (EC2 Amazon Linux 2023)**.

---

## 1. Arquitetura do Módulo de Monitoramento em 3 Níveis

```mermaid
flowchart LR
    subgraph App["Aplicação Origem (Containers Docker)"]
        FE["frontend\nNext.js :3000\nmem_limit 320m"]
        BE["backend + aed_cli\nExpress + C++17 :4000\nmem_limit 320m"]
        WK["worker-pedidos\nNode :worker\nmem_limit 192m"]
        IA["modulo-ia\nPython/BentoML :3001\nmem_limit 256m"]
        DB[("postgres:17\n:5432\nmem_limit 256m")]
        OOM["demo-oom (profile)\nmem_limit 32m"]
    end

    subgraph Coletor["monitor-coletor (C++17 · :4100 · mem_limit 96m)"]
        T1["Thread 1\nHardware / SO\n/proc + statvfs"]
        T2["Thread 2\nContainers\n/var/run/docker.sock"]
        T3["Thread 3\nServiços\nHTTP/TCP Health"]
        BUF["Buffer Sincronizado\naed::FilaCircular(128)\nstd::mutex + condition_variable"]
        T4["Thread 4 (Consumidor)\nTabelaHash + Motor de Alertas\n+ FilaCircular de Eventos(200)"]
        HTTP["HTTP JSON API :4100\nOrdenacao (4) + Buscas (2)"]
    end

    T1 --> BUF
    T2 --> BUF
    T3 --> BUF
    BUF --> T4
    T4 --> HTTP

    App -. "métricas / health" .-> Coletor
    BE -->|"GET /admin/monitoramento/coletor/*"| HTTP
    FE -->|"Painel 3 Níveis (/painel/admin/monitoramento)"| BE
```

---

## 2. Stack Tecnológica Justificada (Etapa 3)

| Camada | Tecnologia | Justificativa |
| --- | --- | --- |
| **Estruturas de dados, ordenação, busca e coletor concorrente** | **C++17 (`g++ -pthread`)** | Permite implementar 100% das estruturas de dados próprias (`ListaEncadeada`, `Pilha`, `Fila`, `FilaCircular`, `TabelaHash`, `ArvoreBinariaBusca`), 4 algoritmos de ordenação e 2 de busca sem depender de coleções prontas nas partes avaliadas, com threads POSIX reais (`std::thread`/`std::mutex`/`std::condition_variable`), leitura direta de `/proc` e Docker Unix Socket consumindo menos de 15 MB de RAM. |
| **Backend principal e API** | **Node.js + Express + TypeScript + Prisma + PostgreSQL** | Centraliza regras de negócio do Origem, autenticação JWT + RBAC (`adminApenas`), transações ACID (`FOR UPDATE`) e proxy seguro para o `monitor-coletor`. |
| **Concorrência demonstrativa auxiliar** | **C# / .NET 10 (`Origem.Concorrencia`)** | Demonstração adicional de lock em memória + `Channel` + `BackgroundService` testada no CI. |
| **Painel em 3 níveis** | **Next.js 16 + React 19 + TypeScript + Tailwind CSS 4** | Interface responsiva aderente ao `DESIGN.md`, com polling de 5s para os 3 níveis (Hardware/SO, Containers, Serviços/Eventos) e aba de Rede/Benchmark. |
| **Coleta de linha de comando (Prática 1)** | **Bash (`scripts/monitor.sh`) + Python (`scripts/carga_threads.py`)** | Compatível com Amazon Linux 2023 e RHEL/Rocky/Ubuntu; gera CSV com CPU, memória, RSS, threads, estado, load average, alertas, `renice` e proteção contra OOM via `SIGTERM`. |
| **Infraestrutura e CI/CD** | **Docker + Docker Compose + GitHub Actions** | Empacotamento reprodutível com limites explícitos de memória (`mem_limit`), testes automatizados (C++, Jest, .NET, Bash) e entrega contínua via GHCR/EC2. |

---

## 3. Mapa de Técnicas — AED + Infraestrutura (Etapa 3)

| Técnica | Onde aplica | Por quê | Complexidade |
| --- | --- | --- | :---: |
| **Lista Duplamente Encadeada (`ListaEncadeada.hpp`) + Inserção Ordenada** | `aed/src/GerenciadorEstoque.cpp` | Mantém o estoque comercial ordenado por prioridade de saída e validade de lotes | Inserção ordenada $O(n)$, início/fim $O(1)$, espaço $O(n)$ |
| **Pilha LIFO (`Pilha.hpp`)** | `aed/src/GerenciadorEstoque.cpp` | Histórico de baixas, reposições e remoções com suporte a Desfazer (*Undo*) | Empilhar / desempilhar $O(1)$ |
| **Fila FIFO (`Fila.hpp`)** | `aed/src/GerenciadorEstoque.cpp` | Atendimento de requisições de pedidos na ordem de chegada | Enfileirar / desenfileirar $O(1)$ |
| **Fila Circular (`FilaCircular.hpp`)** | `monitor/src/main.cpp` e `aed/src/demo_concorrencia.cpp` | Buffer produtor–consumidor de tamanho fixo (128), histórico deslizante de hardware (60) e linha do tempo de eventos (200) sem realocação de memória | Enfileirar / desenfileirar / sobrescrever $O(1)$, espaço $O(k)$ |
| **Tabela Hash (`TabelaHash.hpp`)** | `GerenciadorEstoque.cpp` e `monitor/src/main.cpp` | Índice direto por `produtoId` no estoque e rastreamento de estado prévio de containers/serviços no coletor (detecção de OOMKilled, reinícios e quedas) | Busca / inserção $O(1)$ médio, $O(n)$ pior caso |
| **Árvore Binária de Busca (`ArvoreBinariaBusca.hpp`)** | `aed/src/GerenciadorEstoque.cpp` | Catálogo ordenado por nome com percursos `emOrdem`, `preOrdem`, `posOrdem` e remoção nos 3 casos | $O(\log n)$ médio, $O(n)$ pior caso |
| **Insertion Sort (`Ordenacao.hpp`)** | `monitor/src/main.cpp` (processos/containers) e `benchmark.cpp` | Eficiente em listas pequenas ou quase ordenadas (estável, in-place) | Melhor $O(n)$, médio/pior $O(n^2)$ |
| **Selection Sort (`Ordenacao.hpp`)** | `monitor/src/main.cpp` e `benchmark.cpp` | Minimiza número de trocas; base didática de comparação empírica | $O(n^2)$ em todos os casos |
| **Merge Sort (`Ordenacao.hpp`)** | `monitor/src/main.cpp` (padrão no Nível 1) e `benchmark.cpp` | Garante ordenação estável com pior caso $O(n \log n)$ para tabelas de processos | $O(n \log n)$ tempo, $O(n)$ espaço |
| **Quick Sort (`Ordenacao.hpp`)** | `monitor/src/main.cpp` (padrão no Nível 2) e `benchmark.cpp` | Ordenação rápida in-place com pivô mediana de três | $O(n \log n)$ médio, $O(n^2)$ pior caso |
| **Busca Sequencial (`BuscaSequencial.hpp`)** | `monitor/src/main.cpp` (Nível 1) e `benchmark.cpp` | Busca em vetores não ordenados por nome e baseline de comparação | $O(n)$ |
| **Busca Binária (`BuscaBinaria.hpp`)** | `GerenciadorEstoque.cpp`, `monitor/src/main.cpp` (Nível 1) e `benchmark.cpp` | Localização logarítmica com contagem exata de comparações ($\le \log_2 n + 1$) | $O(\log n)$ |
| **Produtor–Consumidor com Threads + Mutex + Condition Variable** | `monitor/src/main.cpp` e `aed/src/demo_concorrencia.cpp` | 3 threads coletoras + 1 thread consumidora sincronizadas sobre `FilaCircular`, eliminando *race conditions* | Sincronização $O(1)$ por evento |
| **Limites de memória (`mem_limit`) + Monitoramento de `OOMKilled`** | `compose.yaml`, `compose.aws.yaml`, `monitor/src/coleta_docker_http.hpp` | Impede que um container derrube o host inteiro e alerta imediatamente quando memória $\ge 80\%$ ou `OOMKilled=true` | Coleta periódica $O(c)$ ($c$ = containers) |

---

## 4. Como Subir de Graça na AWS (EC2 Amazon Linux 2023)

Projetado para rodar **100% gratuito** no **AWS Free Tier** ou **AWS Academy Learner Lab** em **uma única instância EC2** (sem RDS, sem Load Balancer e sem serviços pagos).

### Passo 1 — Criar a instância EC2 na AWS
1. No console AWS → **EC2** → **Launch Instance**:
   - **Name:** `origem-monitor`
   - **AMI:** **Amazon Linux 2023 AMI** (Free tier eligible)
   - **Instance type:** `t3.micro` ou `t2.micro` (Free tier) — no Learner Lab, `t3.small` (2 GB RAM) também cabe na cota gratuita e deixa o build mais rápido.
   - **Key pair:** crie ou selecione seu arquivo `.pem`.
   - **Storage:** `20 GiB gp3` (dentro dos 30 GiB gratuitos do Free Tier).
   - **Security Group (Inbound rules):**
     - `SSH` — TCP `22` — seu IP
     - `Custom TCP` — TCP `3000` — `0.0.0.0/0` (Frontend + Painel 3 Níveis)
     - `Custom TCP` — TCP `4000` — `0.0.0.0/0` (API Backend)
     - `Custom TCP` — TCP `4100` — opcional (somente se quiser testar o JSON do coletor direto)

### Passo 2 — Conectar via SSH e preparar a máquina
```bash
ssh -i sua-chave.pem ec2-user@IP_PUBLICO_DA_EC2

git clone https://github.com/SEU_USUARIO/Projeto-Integrador-Origem.git
cd Projeto-Integrador-Origem
git checkout main   # ou aed-so antes do merge

chmod +x infra/aws/setup-ec2-al2023.sh scripts/monitor.sh
sudo ./infra/aws/setup-ec2-al2023.sh
newgrp docker
```

O script `setup-ec2-al2023.sh` automaticamente:
- Instala Docker, Docker Compose v2, Git, `procps-ng`, `psmisc`, `python3` e `stress-ng` (quando disponível);
- Cria **2 GB de swap** para evitar que o OOM Killer derrube a instância durante o build;
- Detecta o IP público da EC2 via IMDSv2 e gera o `.env` seguro (fora do Git) com `PUBLIC_SITE_URL` e `PUBLIC_API_URL`.

### Passo 3 — Subir toda a stack na EC2
```bash
docker compose -f compose.aws.yaml up -d --build
docker compose -f compose.aws.yaml ps
```

Acesse no navegador:
- **Aplicação Origem:** `http://IP_PUBLICO_DA_EC2:3000`
- **Painel em 3 Níveis (login admin):** `http://IP_PUBLICO_DA_EC2:3000/painel/admin/monitoramento`
- **Health do coletor C++:** `http://IP_PUBLICO_DA_EC2:4100/api/monitor/resumo`

---

## 5. Roteiro de Demonstrações Ao Vivo (AV2 + Bônus)

### 5.1. Prática 1 — `scripts/monitor.sh` (Amazon Linux 2023)
```bash
# Subir carga multi-thread (funciona em AL2023 mesmo sem EPEL/sysbench)
python3 scripts/carga_threads.py --threads 4 --duracao 60 &

# Monitorar por 20s, alerta de CPU > 80%, limite RSS 512MB, aplicar renice +10
./scripts/monitor.sh python3 1 20 80 512 sim

# Conferir CSV e alertas
column -s, -t medicoes_python3_*.csv | head -10
cat alertas.log
```

### 5.2. Demo ao vivo de Race Condition vs. Versão Corrigida (C++17)
```bash
docker run --rm -v "$PWD:/src" -w /src/aed gcc:13-bookworm bash -c "make test && ./bin/demo_concorrencia && ./bin/benchmark"
```

### 5.3. Demo ao vivo de OOMKilled no Painel (Nível 2 + Linha do Tempo)
```bash
# Com a stack rodando (local ou na AWS):
docker compose -f compose.aws.yaml --profile demo-oom up -d --build demo-oom
```
Em ~8 segundos o container `origem-demo-oom` (limitado a `32m` de RAM) é encerrado pelo **OOM Killer** do kernel Linux. No painel (`/painel/admin/monitoramento`):
1. Aparece o banner vermelho **"Alerta de memória / OOM Killer detectado"**;
2. Na aba **Nível 2 · Containers**, `origem-demo-oom` aparece com badge **`OOMKilled`**;
3. Na aba **Nível 3 · Serviços e Eventos**, o evento **`CRITICO`** fica gravado na linha do tempo.

Para limpar o container da demo depois:
```bash
docker compose -f compose.aws.yaml --profile demo-oom rm -sf demo-oom
```
