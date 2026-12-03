# Metodologia de Benchmark — Projeto Origem

## 1. Objetivo
Definir um procedimento documentado e reproduzível de avaliação de desempenho para o **Projeto Origem**, consolidando as suítes já existentes no repositório (estruturas de dados em C++17 e TypeScript, serviço de IA/recomendações em Python e testes E2E de interface com Cypress) e estabelecendo critérios rigorosos de comparação e reprodutibilidade — inclusive como base metodológica para a **Parte 2 (FCCPD — Unidade 2)** (paralelismo e comunicação entre módulos).

> Nota de transparência: este documento formaliza a metodologia e os procedimentos de execução; os resultados empíricos do benchmark de paralelismo do `modulo-ia` e da comunicação distribuída (`backend` ↔ `modulo-ia`) estão registrados em `docs/medicao-ganho-paralelismo.md`, `docs/medicao-interpretacao-paralelismo.md`, `docs/relatorio-interpretacao-decisoes-tecnicas.md`, `docs/benchmark_amostras_brutas.csv` (`147` registros) e `docs/benchmark_comunicacao_brutas.csv` (`90` registros).

## 2. O Que Será Medido (Métricas)
- **Implementado nas suítes do repositório**:
  - **Estruturas de dados (`aed/src/benchmark.cpp` e `backend/app/src/aed/benchmarks/analise-complexidade.ts`)**: tempo de execução/duração de inserção, busca (linear, binária, tabela hash, árvore binária de busca), enfileiramento/desenfileiramento e empilhamento/desempilhamento por volume.
  - **Serviço de IA — desempenho geral (`modulo-ia/tests/test_performance.py`)**: tempo de execução das recomendações (`time.perf_counter()`), cálculo do **percentil P95** (com critério de referência `<= 2s` no teste) e confirmação do volume processado (`10.000` candidatos).
  - **Serviço de IA — paralelismo sequencial vs. paralelo (`modulo-ia/benchmark_parallel.py`)**: o script coleta **latência** com `time.perf_counter()` e calcula mediana, média e mínimo; o desvio padrão é calculado externamente a partir das amostras brutas de cada configuração em `docs/benchmark_amostras_brutas.csv`. O *throughput* (`produtos/s` no pré-cálculo em lote e `candidatos/s` no ranqueamento unitário) é derivado externamente a partir do volume e da mediana, enquanto o script calcula variação/redução percentual e ganho relativo de paralelismo:

$$\text{Speedup} = \frac{T_{\text{seq}}}{T_{\text{par}}}$$

  - **Comunicação distribuída (`scripts/benchmark-comunicacao.mjs`)**: **latência ponta a ponta** (mediana, média ± desvio padrão, P95, mínimo e máximo em `ms`), **taxa de sucesso HTTP 200**, cabeçalho `X-Recomendacao-Fonte` e **throughput** (`req/s`) em três cenários (`ia_direto`, `backend_com_ia` e `backend_fallback_baseline`).
  - **Interface E2E (`e2e/cypress/e2e/desempenho.cy.js` — TC09)**: tempo até renderização/hidratação com conteúdo esperado em **renderização do catálogo**, **renderização da busca** e **renderização dos detalhes do produto**, acompanhando **média** (`<= 2.000 ms`) e **maior tempo** (sem execução `> 4.000 ms`).

## 3. Ferramentas e Scripts Utilizados
- **C++17**: `aed/src/benchmark.cpp` (`std::chrono` e `std::shuffle` com semente fixa `12345`), compilado/executado via `aed/Makefile` (`make benchmark`).
- **TypeScript / Node.js**: `backend/app/src/aed/benchmarks/analise-complexidade.ts` (`perf_hooks`), executado via script `aed:benchmark` em `backend/app`.
- **IA / Recomendação — desempenho P95 (Python)**: `modulo-ia/tests/test_performance.py` (`time.perf_counter()`), executado com `pytest`.
- **IA / Recomendação — benchmark sequencial vs. paralelo (Python)**: `modulo-ia/benchmark_parallel.py` (`time.perf_counter()`, `ThreadPoolExecutor` e `ProcessPoolExecutor` com `initializer`), executado via `python -m benchmark_parallel`, exportando amostras brutas para `docs/benchmark_amostras_brutas.csv`.
- **Comunicação distribuída `backend` ↔ `modulo-ia` (Node.js)**: `scripts/benchmark-comunicacao.mjs` (`performance.now()`, `fetch` nativo, carimbo automático de `git_sha`, `branch`, `timestamp_utc` e `environment`), exportando amostras brutas para `docs/benchmark_comunicacao_brutas.csv`.
- **End-to-End / UI**: `e2e/cypress/e2e/desempenho.cy.js` (TC09), executado via Cypress em `e2e`.

## 4. Configurações da Máquina e do Ambiente
### 4.1. Máquina de execução do benchmark de paralelismo (CSV atual — `2026-11-24`)
- **Sistema operacional**: Microsoft Windows 11 — Versão `10.0.26300-SP0` (PowerShell)
- **Processador (CPU)**: `11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz` (`2419 MHz`, 4 núcleos físicos / 8 CPUs lógicas)
- **Memória RAM**: `15,80 GB`
- **Runtime Python**: `3.14.7` (validação da suíte `pytest` também executada em container Docker `python:3.13-slim`)
- **Estado de carga da máquina**: execução local dedicada sem outros benchmarks concorrentes; ambiente reproduzível via `python -m benchmark_parallel`.

### 4.2. Máquina de referência adicional (validação de metodologia inicial)
- **Sistema operacional**: Microsoft Windows 11 Home — Versão `10.0.26200` (Build `26200`)
- **Processador (CPU)**: `AMD Ryzen 7 8840HS w/ Radeon 780M Graphics` (8 núcleos físicos / 16 threads lógicas, clock máx. `3301 MHz`)
- **Memória RAM**: `13,79 GB`
- **Runtimes**: Node.js `v24.18.0` | npm `11.16.0` | Python `3.13.14`

## 5. Volume de Dados e Carga de Teste
- **Benchmark de paralelismo da IA (`modulo-ia/benchmark_parallel.py`)**:
  - **Cenário 1 (ranqueamento unitário)**: `100`, `1.000` e `5.000` candidatos determinísticos.
  - **Cenário 2 (pré-cálculo de recomendações em lote)**: lotes de `200`, `500` e `1.000` produtos de referência avaliados contra um catálogo determinístico de `1.000` peças (top-5 por produto), comparando sequencial, `ThreadPoolExecutor` (`w=4`) e `ProcessPoolExecutor` (`w=2` e `w=4`).
- **Benchmark C++ (`aed/src/benchmark.cpp`)**: volumes sintéticos `N1 = 100`, `N2 = 1.000`, `N3 = 10.000`, `N4 = 50.000` e `N5 = 100.000` registros, utilizando semente fixa (`12345`) no embaralhamento da árvore via `std::shuffle` e amostras determinísticas e distribuídas ao longo do conjunto de dados (mesmos elementos nas estruturas comparadas).
- **Benchmark TypeScript (`backend/app/src/aed/benchmarks/analise-complexidade.ts`)**: volumes de `100`, `1.000`, `10.000` e `50.000` registros, com índices de busca calculados deterministicamente e distribuídos ao longo do conjunto de dados. Possui pendência conhecida de embaralhamento para a árvore binária (ver Seção 7).
- **Benchmark de IA (`modulo-ia/tests/test_performance.py`)**: lote sintético de `10.000` candidatos por execução.
- **Teste de desempenho E2E (`e2e/cypress/e2e/desempenho.cy.js`)**: fluxos de catálogo, busca e detalhes de produto, utilizando o produto criado pela preparação do cenário de teste (`cy.criarProdutoAprovado()`). O teste atual não estabelece uma massa de `10.000` produtos.

## 6. Número de Repetições e Aquecimento (Warm-up)
- **Estado atual nas suítes**:
  - `modulo-ia/benchmark_parallel.py`: **2 execuções de aquecimento** (*warm-up*) descartadas + **7 repetições cronometradas** por configuração (`147` amostras brutas no CSV). O script calcula internamente mediana, média e mínimo, e grava no CSV as amostras, a mediana e a média. O desvio padrão apresentado nos relatórios é calculado externamente a partir das sete amostras brutas de cada configuração. O script também calcula speedup e variação/redução percentual; o throughput dos relatórios é derivado externamente da mediana.
  - `scripts/benchmark-comunicacao.mjs`: **5 execuções de aquecimento** (*warm-up*) descartadas + **30 repetições cronometradas** por cenário (`90` amostras brutas em `docs/benchmark_comunicacao_brutas.csv`), consolidando mediana, média, desvio padrão, P95, mínimo/máximo e throughput.
  - `e2e/cypress/e2e/desempenho.cy.js` (TC09): **10 medições** por operação (calcula média e máximo).
  - `modulo-ia/tests/test_performance.py`: **20 execuções** de recomendação (calcula P95).
  - `aed/src/benchmark.cpp` e `backend/app/src/aed/benchmarks/analise-complexidade.ts`: não possuem laço multi-repetição nem estatística consolidada entre rodadas no código atual.
- **Parâmetro definido para os benchmarks de estruturas de dados (C++ e TypeScript)**:
  - **3 execuções de aquecimento (*warm-up*)** descartadas antes da coleta.
  - **10 execuções efetivamente medidas** por volume.
  - Registro consolidado de **média**, **mediana** e **desvio padrão** nos relatórios de execução (e **P95** quando aplicável).

## 7. Condições Equivalentes para Testes Comparativos
- Utilizar a mesma massa de dados e/ou semente determinística entre cenários comparados, com amostras determinísticas e distribuídas ao longo do conjunto de dados.
- **Embaralhamento e equivalência na árvore binária**: o benchmark C++ já utiliza `std::shuffle` com semente fixa (`12345`). No benchmark TypeScript (`analise-complexidade.ts`), há problema pendente no comparador do `.sort()` (`() => ((produtos.length * 31) % 2 === 0 ? 1 : -1)`), que não embaralha adequadamente; a correção definida é substituir por embaralhamento válido (Fisher-Yates) com semente fixa.
- **Separação entre preparação e medição**: setup de dados e construção de índices devem ficar fora do trecho cronometrado. Nos benchmarks atuais de busca linear (C++ e TypeScript), a conversão de lista encadeada para vetor/array ocorre dentro do tempo medido — o procedimento recomenda ajustar os scripts para isolar exclusivamente a operação de busca.
- Impedir eliminação de código morto (*dead code elimination*), manter condições controladas de execução (mesma máquina/ambiente, sem cargas paralelas fora do escopo) e interpretar resultados relacionando ganhos e gargalos às escolhas de arquitetura e paralelismo.

## 8. Comandos para Reproduzir o Benchmark

### Benchmark C++ (AED)
    cd aed && make benchmark

### Benchmark TypeScript (AED)
    npm --prefix backend/app run aed:benchmark

### Benchmark de paralelismo da IA (gera `docs/benchmark_amostras_brutas.csv`)
    cd modulo-ia
    python -m benchmark_parallel

### Benchmark de comunicação distribuída `backend` ↔ `modulo-ia` (gera `docs/benchmark_comunicacao_brutas.csv`)
    # Com Docker Compose ativo (postgres, modulo-ia e backend):
    node scripts/benchmark-comunicacao.mjs --scenarios ia_direto,backend_com_ia
    # Cenário de indisponibilidade/fallback (com modulo-ia parado):
    docker compose stop modulo-ia
    node scripts/benchmark-comunicacao.mjs --scenarios backend_fallback_baseline --append
    docker compose start modulo-ia

### Benchmark de desempenho da IA (no ambiente Python ou Docker do `modulo-ia`)
    docker build --target test --progress=plain ./modulo-ia
    # ou localmente com pytest instalado:
    cd modulo-ia && pytest tests/test_performance.py -v

### Benchmark E2E de interface (Cypress)
    npm --prefix e2e test -- --spec cypress/e2e/desempenho.cy.js

## 9. Benchmark de rede HTTP e painel de telemetria

### Métricas e escopo

O coletor `scripts/benchmark-rede.mjs` faz cinco requisições sequenciais de aquecimento
(descartadas) e, por padrão, 100 requisições medidas por cenário. `BENCH_WARMUPS`,
`BENCH_REPEATS` e `BENCH_TIMEOUT_MS` permitem ajustar aquecimento, repetições e timeout.
Os cenários `api` e `modulo-ia` consultam, respectivamente, `/health` do backend e
`/readyz` do módulo de IA. Cada chamada tem timeout configurável, e as amostras brutas
são exportadas para CSV com o horário, ambiente, status HTTP, duração e bytes recebidos.
Use `--saida=caminho.csv` para escolher o arquivo, `--anexar` para acrescentar amostras,
`BACKEND_URL` e `IA_BASE_URL` para apontar a outros endereços.

- **Latência:** média, mínimo, máximo, P95 e P99 em milissegundos. Os percentis usam o
  método nearest-rank (índice `ceil(N × p) - 1`) e incluem requisições com falha que
  tenham uma duração observável, inclusive timeout.
- **Vazão:** respostas HTTP bem-sucedidas por segundo e bytes de corpo recebidos por
  segundo (KB/s, base 1024), no intervalo medido.
- **Perda HTTP:** requisições com resposta não-2xx, erro de conexão ou timeout dividido
  pelo total de tentativas. Isso é perda observada de requisições na camada HTTP e **não**
  mede perda de pacotes IP/ICMP.
- **Jitter:** média aritmética de `|Lᵢ − Lᵢ₋₁|` entre latências consecutivas, seguindo a
  ideia de variação entre atrasos (RFC 3550). O script também informa desvio-padrão
  populacional; são estatísticas distintas e não intercambiáveis.
- **Recursos:** CPU do SO amostrada antes/depois do lote, RSS e heap do processo do
  coletor ao final do lote, além das contagens da fila PostgreSQL (quando a leitura
  autenticada de telemetria está disponível). Não interprete RSS/heap do coletor como
  memória do backend.

### Execução reproduzível

Com os serviços locais ativos:

```sh
node scripts/benchmark-rede.mjs --cenario=api --cenario=modulo-ia
```

Para registrar também cada resumo no histórico em memória do painel, forneça
`ADMIN_BEARER_TOKEN` de um administrador. O histórico é limitado a 30 itens por
instância do backend, não persistido e não compartilhado entre réplicas; o CSV continua
sendo o artefato bruto para análise. Por exemplo:

```sh
ADMIN_BEARER_TOKEN="<token>" node scripts/benchmark-rede.mjs \
  --cenario=api --cenario=modulo-ia --saida=docs/benchmark_rede_brutas.csv
```

O painel `/painel/admin/monitoramento` consulta `GET /admin/monitoramento/rede` a cada
15 segundos. Ele apresenta as últimas métricas publicadas, saúde de API/PostgreSQL/IA,
CPU do SO, memória do backend, filas duráveis e uma série histórica local à instância.
Limiar inicial de alerta visual: P95 acima de 500 ms, falhas HTTP acima de 1%, jitter
acima de 100 ms ou serviço indisponível. Esses valores são indicadores operacionais
provisórios, não SLOs validados; devem ser recalibrados com medições em carga e metas do
negócio.

### Resultados desta execução e interpretação

Execução local em **2026-12-03 16:58 UTC**, 5 warm-ups descartados e 100 chamadas
sequenciais por endpoint. O benchmark atingiu os serviços publicados em `localhost`,
com backend, PostgreSQL e módulo IA em containers Docker. Ambiente reportado pelo
coletor: Linux `6.8.0-1070-azure`, AMD EPYC 9V74, 2 CPUs disponíveis, Node
`v24.22.2`. Amostras brutas: [`benchmark_rede_brutas.csv`](./benchmark_rede_brutas.csv),
commit `566094a`.

| Cenário | Latência média | Mín. / máx. | P95 / P99 | Vazão | Transferência | Falhas HTTP | Jitter | Desvio-padrão |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| API `/health` | 1,82 ms | 1,15 / 7,24 ms | 2,98 / 4,50 ms | 544,35 req/s | 7,97 KB/s | 0/100 (0%) | 0,52 ms | 0,83 ms |
| IA `/readyz` | 1,56 ms | 1,13 / 6,30 ms | 2,95 / 4,38 ms | 637,28 req/s | 0,62 KB/s | 0/100 (0%) | 0,38 ms | 0,74 ms |

Durante os lotes, o coletor observou CPU total do SO de `81,1%` na chamada da API e
`71,0%` na chamada da IA; seu próprio processo terminou com RSS/heap de `87,6/12,2 MB`
e `91,5/10,7 MB`, respectivamente. As filas PostgreSQL estavam em `0` pendentes,
`0` processando e `0` falhas. Uma consulta separada ao endpoint administrativo
confirmou API e PostgreSQL operacionais, IA operacional (`/readyz` em 3,53 ms) e os
dois resumos presentes no histórico.

As respostas foram rápidas e não houve falhas HTTP nos lotes observados. O endpoint
`/health` faz uma consulta simples ao banco, enquanto `/readyz` mede a sonda de
disponibilidade da IA; esses tempos são de ponta a ponta no caminho local até os
containers, não uma medição de internet ou de usuários externos. A diferença entre
média e máximo (até 7,24 ms) mostra alguma variação, mas P95/P99 abaixo de 5 ms e
jitter abaixo de 1 ms nesta pequena carga não apontam cauda relevante neste ensaio.
Como há exatamente 100 amostras, P99 fica próximo ao extremo superior e é uma
estimativa grosseira, não um SLO ou garantia de capacidade. A vazão resulta de
requisições sequenciais e não representa concorrência máxima.

CPU reportada é uma leitura grosseira do host compartilhado e inclui trabalho alheio
ao teste; não atribua os 71–81% ao backend ou à IA. RSS/heap são do processo Node do
coletor, não dos containers de serviço. A ausência de falhas de requisição HTTP não
prova ausência de perda IP. Em operação real, caudas de latência e jitter elevados
podem alongar checkout e atrasar consumo da fila; falhas/retries aumentam a carga e
exigem idempotência para não repetir baixa de estoque ou pagamento. Para avaliar tais
efeitos, execute carga concorrente representativa, mantenha séries mais longas e
colete métricas de rede diretamente no host/infraestrutura.