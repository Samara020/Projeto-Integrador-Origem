# Modelagem de Solução Comercial com Estruturas de Dados (AED em C++) — Sistema Origem

Este documento descreve a modelagem e implementação completa das estruturas de dados e algoritmos de busca desenvolvidos em **C++ moderno (C++17)** para a gestão de estoque, pedidos e catálogo do marketplace **Origem**, atendendo integralmente aos requisitos de **Algoritmos e Estruturas de Dados (AED — Unidade 2)**.

> **Implementação oficial da disciplina:** `aed/` em C++17 é a fonte de verdade de AED. O código paralelo em `backend/app/src/aed/` é um espelho para estudo, não deve ser tratado como implementação avaliada da disciplina. O backend pode consumir o executável C++ por um processo persistente JSON Lines, mas o estado do motor é volátil e não substitui o PostgreSQL no checkout real.

---

## 1. Visão Geral da Solução Comercial em C++

No ecossistema do marketplace Origem, o artesanato e os produtos regionais exigem regras de negócio específicas para o controle de estoque e ciclo de vida dos pedidos:

1. **Estoque de Produtos em Lista Encadeada:** Os lotes de peças e produtos disponíveis são armazenados em uma **Lista Duplamente Encadeada** (`aed::ListaEncadeada<T>`).
2. **Priorização da Saída de Estoque por Inserção Ordenada:** Produtos perecíveis ou com data de validade (ex.: doces e queijos artesanais) e peças com maior urgência de despacho são inseridos de forma **ordenada** com base na data de vencimento (FIFO por validade) ou nível de prioridade comercial via `inserirOrdenado(dado, comparador)`.
3. **Pedidos/Requisições em Fila:** Os pedidos são organizados em uma **Fila FIFO** (`aed::Fila<T>`), garantindo atendimento na ordem de chegada com complexidade $O(1)$ por enfileiramento e desenfileiramento. A estrutura AED, isoladamente, não é thread-safe; a sincronização entre produtores concorrentes pertence à etapa de SO.
4. **Histórico de Operações e Desfazer em Pilha:** Baixas, reposições e remoções registram operações em uma **Pilha LIFO** (`aed::Pilha<T>`). O comando de **Desfazer (*Undo*)** restaura o saldo ou o produto removido e atualiza os índices associados.
5. **Índice de Estoque por Tabela Hash:** Para consultas ultrarrápidas $O(1)$ por código de produto (ex.: `PRD-000201`), o estoque possui um índice baseado em **Tabela Hash** (`TabelaHash<K, V>`) com encadeamento separado (*separate chaining*) para tratamento de colisões e redimensionamento automático (*rehash*) quando o fator de carga ultrapassa $0.75$.
6. **Busca no Catálogo com Árvore Binária de Busca (ABB) e Busca Binária:** O gerenciador oferece busca exata por nome pela ABB e por busca binária em um vetor mantido ordenado por nome.

### Diagrama do módulo AED

```mermaid
flowchart LR
    P["Produto / ItemEstoque"] --> L["Lista de estoque\nprioridade e validade"]
    P --> H["Tabela Hash\nprodutoId -> ItemEstoque"]
    P --> A["ABB\nnome + produtoId"]
    P --> V["Catálogo ordenado por nome\nBusca Binária"]
    R["PedidoRequisicao"] --> F["Fila FIFO"]
    F -->|"baixa validada antes de remover da fila"| H
    H -->|"baixa / reposição / remoção"| S["Pilha de OperacaoHistorico"]
    S -->|"undo"| H
    S -->|"restaura remoção"| L
    S -->|"atualiza"| A
    S -->|"atualiza"| V
```

O acesso por código de produto é feito pela Hash (O(1) médio). A ABB e o vetor ordenado por nome são índices de consulta integrados ao gerenciador e mantidos junto com a lista e a Hash nas operações suportadas.

---

## 2. Tabela de Complexidade Assintótica (Big-O)

Abaixo está o comparativo teórico de complexidade de tempo e espaço de cada estrutura implementada:

| Estrutura / Algoritmo | Operação Principal | Melhor Caso | Caso Médio | Pior Caso | Complexidade Espacial |
|---|---|:---:|:---:|:---:|:---:|
| **Lista Duplamente Encadeada** | Inserção no início/fim | $O(1)$ | $O(1)$ | $O(1)$ | $O(n)$ |
| **Lista (Inserção Ordenada)** | Inserção mantendo ordem | $O(1)$ | $O(n)$ | $O(n)$ | $O(n)$ |
| **Lista Encadeada** | Busca linear por chave | $O(1)$ | $O(n)$ | $O(n)$ | $O(n)$ |
| **Fila (FIFO Encadeada)** | Enfileirar / Desenfileirar | $O(1)$ | $O(1)$ | $O(1)$ | $O(n)$ |
| **Pilha (LIFO Encadeada)** | Empilhar / Desempilhar (Undo) | $O(1)$ | $O(1)$ | $O(1)$ | $O(n)$ |
| **Tabela Hash (Separate Chaining)** | Inserção / Busca / Remoção | $O(1)$ | $O(1)$ | $O(n)$ | $O(n + m)$ |
| **Árvore Binária de Busca (BST)** | Inserção / Busca / Remoção | $O(1)$ | $O(\log n)$ | $O(n)$ | $O(n)$ |
| **Busca Binária (Array)** | Localização de elemento | $O(1)$ | $O(\log n)$ | $O(\log n)$ | $O(1)$ iterativo / $O(\log n)$ recursivo |

---

## 3. Detalhamento dos Componentes Implementados em C++17

### 3.1. Lista Duplamente Encadeada (`aed/include/ListaEncadeada.hpp`)
- Nós duplamente encadeados (`NoDuplo<T>`) com ponteiros `anterior` e `proximo`.
- Gerenciamento de memória com RAII, evitando vazamentos (*memory leaks*).
- Método `inserirOrdenado(const T&, Comparador comp)`: insere mantendo os itens estritamente ordenados segundo critério arbitrário (ex.: prioridade de saída ou prazo de validade).

### 3.2. Fila FIFO de Pedidos (`aed/include/Fila.hpp`)
- Implementada com nós encadeados e ponteiros para `inicio_` e `fim_`, garantindo complexidade $O(1)$ tanto para `enfileirar` quanto para `desenfileirar`.
- Métodos auxiliares: `espiar`, `estaVazia`, `tamanho` e `paraVetor`.

### 3.3. Pilha LIFO de Desfazer (`aed/include/Pilha.hpp`)
- Implementada com nós encadeados e ponteiro de `topo_` garantindo $O(1)$ estrito em `empilhar` e `desempilhar`.
- Serve como base para o padrão *Command / Undo*: baixas/reposições guardam o saldo anterior e remoções guardam o produto completo para restauração.

### 3.4. Gerenciador Comercial de Estoque (`aed/include/GerenciadorEstoque.hpp` e `aed/src/GerenciadorEstoque.cpp`)
- Unifica `ListaEncadeada` (estoque ordenado por prioridade/validade), `Fila` (pedidos pendentes), `Pilha` (histórico de operações), `TabelaHash` (índice por código), ABB e catálogo ordenado por nome.
- `cadastrarProduto(item)`: insere ou atualiza o estoque, reposicionando itens alterados e sincronizando todos os índices.
- `consultarPorCodigo(produtoId)`: consulta o índice Hash sem percorrer a lista.
- `buscarPorNomeABB(nome)` e `buscarPorNomeBinaria(nome)`: consultam o mesmo catálogo por dois algoritmos, com nomes exatos.
- `removerProduto(produtoId)`: remove o produto dos índices e da lista e registra o snapshot para permitir desfazer.
- `solicitarPedido(pedido)`: enfileira a requisição na Fila FIFO.
- `processarProximoPedidoComStatus()`: só desenfileira depois de uma baixa bem-sucedida; informa fila vazia, produto inexistente ou estoque insuficiente sem perder o pedido.
- `desfazerUltimaOperacao()`: restaura saldo ou produto removido e sincroniza a lista e os índices.

### 3.5. Tabela Hash com Encadeamento (`aed/include/TabelaHash.hpp`)
- Índice direto por código do produto (`PRD-XXXXXX`).
- Encadeamento separado com `std::list` em cada bucket para tratar colisões.
- Função Hash polinomial djb2 / Horner para strings.
- Monitoramento de fator de carga com redimensionamento dinâmico (`rehash`) dobrando a capacidade quando $\text{fator} > 0.75$.

### 3.6. Árvore Binária de Busca (`aed/include/ArvoreBinariaBusca.hpp`)
- BST genérica com suporte a comparadores customizados.
- Integrada ao catálogo do gerenciador e ordenada por nome e código do produto; permite busca exata por nome.
- Remoção completa cobrindo os 3 casos:
  1. Nó folha (sem filhos);
  2. Nó com 1 filho;
  3. Nó com 2 filhos (substituição pelo sucessor em-ordem).
- Percursos `emOrdem` (ordem crescente), `preOrdem` e `posOrdem`.

### 3.7. Algoritmos de Busca Binária (`aed/include/BuscaBinaria.hpp`)
- Implementações iterativa (`buscaBinaria`) e recursiva (`buscaBinariaRecursiva`).
- Estrutura `ResultadoBusca` registrando índice, flag de sucesso e número exato de comparações efetuadas para comprovação empírica de $\le \log_2(n) + 1$.
- O gerenciador mantém também um vetor do catálogo ordenado por nome, atualizado nas mutações, e oferece busca binária por nome.

---

## 4. Testes com Dados Sintéticos e Análise de Desempenho

O programa de benchmark em `aed/src/benchmark.cpp` gera volumes sintéticos de produtos em 5 escalas: $N = 100, 1.000, 10.000, 50.000$ e $100.000$ itens.

### Metodologia de coleta

O benchmark atual executa **3 aquecimentos descartados e 10 repetições medidas** em cada volume ($N = 100$, $1.000$, $10.000$, $50.000$ e $100.000$). Para tempos, apresenta média e desvio padrão; para busca binária, também apresenta a média de comparações. Os valores variam com o compilador, a máquina e a carga do ambiente, então devem ser coletados na execução reproduzível em vez de tratados como resultados universais.

Na ABB, cada repetição embaralha a mesma massa sintética com uma semente determinística. A preparação da lista usada para a comparação linear fica fora do intervalo cronometrado da busca.

---

## 5. Como Compilar e Rodar

Na raiz do repositório ou dentro da pasta `aed/`:

```bash
cd aed

# Compilar e rodar toda a suíte de testes unitários em C++
make test

# Compilar a CLI JSON Lines para integração local
make aed_cli
./bin/aed_cli

# Compilar e rodar o benchmark de complexidade com dados sintéticos
make benchmark
```
