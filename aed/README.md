# Módulo de Algoritmos e Estruturas de Dados (AED) em C++17 — Sistema Origem

Este módulo implementa a solução de **Estruturas de Dados e Algoritmos de Busca** em **C++ moderno (C++17)** para atender aos requisitos da disciplina de **AED (Unidade 2)** no marketplace **Origem**.

> **Implementação oficial de AED:** o código em `aed/` é a fonte de verdade da disciplina e dos exercícios de estruturas de dados. `backend/app/src/aed/` contém uma implementação TypeScript paralela para estudo, mas não é o motor oficial. O backend também pode consumir o executável C++ por um processo persistente JSON Lines; o PostgreSQL continua sendo a fonte de verdade do checkout.

---

## 1. Estrutura do Diretório

```text
aed/
├── include/
│   ├── ListaEncadeada.hpp       # Lista Duplamente Encadeada com inserção ordenada
│   ├── Fila.hpp                 # Fila FIFO encadeada (O(1))
│   ├── Pilha.hpp                # Pilha LIFO encadeada (O(1)) com suporte a Desfazer
│   ├── GerenciadorEstoque.hpp   # Gerenciador, índices e processamento de pedidos
│   ├── TabelaHash.hpp           # Índice de estoque por código com separate chaining e rehash
│   ├── ArvoreBinariaBusca.hpp   # BST com percursos e remoção nos 3 casos
│   └── BuscaBinaria.hpp         # Busca Binária iterativa e recursiva com contagem
├── src/
│   ├── GerenciadorEstoque.cpp   # Implementação dos métodos do estoque comercial
│   ├── cli.cpp                 # CLI JSON Lines para integração local
│   └── benchmark.cpp            # Testes empíricos com volumes sintéticos (100 a 100.000)
├── tests/
│   ├── test_estruturas.cpp      # Testes unitários de Lista, Fila, Pilha e Undo
│   ├── test_buscas.cpp          # Testes unitários de Hash, BST e Busca Binária
│   └── test_cli.sh              # Teste de integração dos comandos JSON
└── Makefile                     # Script de compilação automatizada
```

---

## 2. Compilação e Execução

### Pré-requisitos
- Compilador C++17 (`g++ >= 9` ou `clang++`)
- `make`

### Rodar os Testes Automatizados
```bash
cd aed
make test
```
*Compila testes, benchmark e CLI; executa os testes unitários e um fluxo de integração da CLI, cobrindo casos de borda, colisões, remoções, undo e pedidos com estoque insuficiente.*

### Rodar o Benchmark e Análise de Complexidade
```bash
cd aed
make benchmark
```
*Gera conjuntos sintéticos de dados em 5 volumes ($N = 100, 1.000, 10.000, 50.000, 100.000$), descarta 3 aquecimentos, mede 10 repetições por volume e imprime média e desvio padrão.*

### Integrar pela CLI JSON

`make aed_cli` compila `bin/aed_cli`. O processo recebe **um objeto JSON por linha** (JSON Lines), mantém o estoque em memória até encerrar e escreve uma resposta JSON por comando. Os comandos disponíveis são `inserir`, `consultar`, `buscar_nome_abb`, `buscar_nome_binaria`, `remover`, `solicitar_pedido`, `processar_pedido`, `desfazer`, `listar` e `listar_pedidos`.

```bash
cd aed
make aed_cli
./bin/aed_cli <<'JSONL'
{"comando":"inserir","id":"1","produtoId":"PRD-1","nome":"Vaso de barro","quantidade":3,"prioridadeSaida":1,"validade":"2027-01-01"}
{"comando":"consultar","produtoId":"PRD-1"}
{"comando":"solicitar_pedido","pedidoId":"PED-1","produtoId":"PRD-1","quantidade":2}
{"comando":"processar_pedido"}
{"comando":"desfazer"}
{"comando":"listar"}
JSONL
```

Campos do produto: `id`, `produtoId`, `nome`, `quantidade`, `prioridadeSaida` e `validade` (opcional, ISO 8601 ou `null`). `processar_pedido` tenta processar o pedido mais antigo já enfileirado; em falta de produto/estoque, retorna o status correspondente e preserva a fila. A resposta de erro usa `{"ok":false,"erro":"..."}` ou, para processamento, `{"ok":false,"status":"..."}`. A CLI é uma interface local de integração; ela não abre uma porta de rede e não substitui uma camada de transporte segura.

### Diagrama das estruturas

```mermaid
flowchart LR
    P["Produto / ItemEstoque"] --> L["Lista de estoque\nordenada por prioridade e validade"]
    P --> H["Tabela Hash\nprodutoId -> produto"]
    P --> A["ABB\níndice por nome e produtoId"]
    P --> V["Catálogo ordenado por nome\nBusca Binária"]
    Q["Pedidos recebidos"] --> F["Fila FIFO"]
    F -->|"processa somente se a baixa for válida"| H
    H -->|"baixa / reposição"| S["Pilha de histórico"]
    H -->|"remoção"| S
    S -->|"desfazer"| H
    S -->|"desfazer remoção"| L
    S -->|"sincroniza índices"| A
    S -->|"sincroniza catálogo"| V
```

O acesso por código usa a Hash (O(1) médio). A ABB atende busca exata por nome; a busca binária consulta um vetor mantido ordenado por nome. A lista permanece ordenada para priorizar saída de estoque, independentemente da ordenação do catálogo.

O gerenciador AED é síncrono e não oferece segurança para acesso concorrente por threads; a sincronização deve ser aplicada pela camada de SO que o consumir.

### Limpar os Binários Gerados
```bash
cd aed
make clean
```
