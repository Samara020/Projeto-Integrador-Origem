#include <cassert>
#include <iostream>
#include <random>
#include <string>
#include <vector>

#include "BuscaBinaria.hpp"
#include "BuscaSequencial.hpp"
#include "FilaCircular.hpp"
#include "Ordenacao.hpp"

using namespace aed;

static bool estaOrdenado(const std::vector<int>& v) {
    for (size_t i = 1; i < v.size(); ++i) {
        if (v[i] < v[i - 1]) {
            return false;
        }
    }
    return true;
}

static void testarFilaCircular() {
    FilaCircular<int> fila(3);
    assert(fila.estaVazia());
    assert(!fila.estaCheia());
    assert(fila.capacidade() == 3);

    assert(fila.enfileirar(10));
    assert(fila.enfileirar(20));
    assert(fila.enfileirar(30));
    assert(fila.estaCheia());
    assert(!fila.enfileirar(40));

    assert(fila.espiar() == 10);
    assert(fila.ultimo() == 30);
    assert(fila.desenfileirar() == 10);
    assert(fila.enfileirar(40));  // wrap-around do indice fim_
    assert(fila.tamanho() == 3);

    auto itens = fila.paraVetor();
    assert((itens == std::vector<int>{20, 30, 40}));

    // Janela deslizante: sobrescreve o mais antigo quando cheia
    fila.sobrescrever(50);
    itens = fila.paraVetor();
    assert((itens == std::vector<int>{30, 40, 50}));

    int saida = 0;
    assert(fila.tentarDesenfileirar(saida) && saida == 30);
    assert(fila.desenfileirar() == 40);
    assert(fila.desenfileirar() == 50);
    assert(fila.estaVazia());
    assert(!fila.tentarDesenfileirar(saida));

    bool lancou = false;
    try {
        (void)fila.desenfileirar();
    } catch (const std::out_of_range&) {
        lancou = true;
    }
    assert(lancou);

    std::cout << "[OK] FilaCircular (wrap-around, janela deslizante e bordas)\n";
}

static void testarAlgoritmosOrdenacao() {
    std::vector<std::vector<int>> casos = {
        {},
        {42},
        {5, 4, 3, 2, 1},
        {1, 2, 3, 4, 5},
        {3, 1, 2, 3, 1, 0, -5, 100, 3, 2},
    };

    std::mt19937 rng(2026);
    std::uniform_int_distribution<int> dist(-500, 500);
    std::vector<int> aleatorio;
    for (int i = 0; i < 200; ++i) {
        aleatorio.push_back(dist(rng));
    }
    casos.push_back(aleatorio);

    for (const auto& entrada : casos) {
        auto vInsertion = entrada;
        auto vSelection = entrada;
        auto vMerge = entrada;
        auto vQuick = entrada;

        const auto stIns = insertionSort(vInsertion);
        const auto stSel = selectionSort(vSelection);
        const auto stMer = mergeSort(vMerge);
        const auto stQui = quickSort(vQuick);

        assert(estaOrdenado(vInsertion));
        assert(estaOrdenado(vSelection));
        assert(estaOrdenado(vMerge));
        assert(estaOrdenado(vQuick));
        assert(vInsertion == vSelection);
        assert(vSelection == vMerge);
        assert(vMerge == vQuick);

        if (entrada.size() >= 100) {
            assert(stMer.comparacoes < stSel.comparacoes);
            assert(stQui.comparacoes < stSel.comparacoes);
            (void)stIns;
        }
    }

    // Ordenacao decrescente por comparador customizado (ex.: processos por RSS)
    std::vector<int> valores = {12, 85, 4, 99, 30};
    mergeSort(valores, [](int a, int b) { return a > b; });
    assert((valores == std::vector<int>{99, 85, 30, 12, 4}));

    std::cout << "[OK] Ordenacao (insertion, selection, merge, quick)\n";
}

static void testarBuscaSequencialVsBinaria() {
    std::vector<int> ordenado;
    for (int i = 0; i < 1024; ++i) {
        ordenado.push_back(i * 3);
    }

    const int alvo = 900 * 3;
    const auto rSeq = buscaSequencial(ordenado, alvo);
    const auto rBin = buscaBinaria(ordenado, alvo);

    assert(rSeq.encontrado && rSeq.index == 900);
    assert(rBin.encontrado && rBin.index == 900);
    assert(rSeq.comparacoes == 901);
    assert(rBin.comparacoes <= 11);

    const auto naoEncontradoSeq = buscaSequencial(ordenado, 999999);
    const auto naoEncontradoBin = buscaBinaria(ordenado, 999999);
    assert(!naoEncontradoSeq.encontrado && naoEncontradoSeq.comparacoes == 1024);
    assert(!naoEncontradoBin.encontrado && naoEncontradoBin.comparacoes <= 11);

    std::cout << "[OK] BuscaSequencial (" << rSeq.comparacoes
              << " comparacoes) vs BuscaBinaria (" << rBin.comparacoes
              << " comparacoes)\n";
}

int main() {
    testarFilaCircular();
    testarAlgoritmosOrdenacao();
    testarBuscaSequencialVsBinaria();
    std::cout << "Todos os testes de FilaCircular, Ordenacao e Buscas passaram!\n";
    return 0;
}
