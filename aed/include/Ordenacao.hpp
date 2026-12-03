#ifndef AED_ORDENACAO_HPP
#define AED_ORDENACAO_HPP

#include <cstddef>
#include <functional>
#include <utility>
#include <vector>

namespace aed {

struct EstatisticasOrdenacao {
    size_t comparacoes = 0;
    size_t trocas = 0;
};

template <typename T>
struct MenorPadrao {
    bool operator()(const T& a, const T& b) const {
        return a < b;
    }
};

// Insertion Sort: melhor O(n), medio/pior O(n^2), estavel, espaco O(1).
template <typename T, typename Comparador = MenorPadrao<T>>
EstatisticasOrdenacao insertionSort(std::vector<T>& vetor,
                                    Comparador comp = Comparador()) {
    EstatisticasOrdenacao stats{};
    const size_t n = vetor.size();
    for (size_t i = 1; i < n; ++i) {
        T chave = vetor[i];
        size_t j = i;
        while (j > 0) {
            ++stats.comparacoes;
            if (comp(chave, vetor[j - 1])) {
                vetor[j] = vetor[j - 1];
                ++stats.trocas;
                --j;
            } else {
                break;
            }
        }
        vetor[j] = chave;
    }
    return stats;
}

// Selection Sort: O(n^2) em todos os casos, nao estavel, espaco O(1).
template <typename T, typename Comparador = MenorPadrao<T>>
EstatisticasOrdenacao selectionSort(std::vector<T>& vetor,
                                    Comparador comp = Comparador()) {
    EstatisticasOrdenacao stats{};
    const size_t n = vetor.size();
    for (size_t i = 0; i + 1 < n; ++i) {
        size_t indiceMelhor = i;
        for (size_t j = i + 1; j < n; ++j) {
            ++stats.comparacoes;
            if (comp(vetor[j], vetor[indiceMelhor])) {
                indiceMelhor = j;
            }
        }
        if (indiceMelhor != i) {
            std::swap(vetor[i], vetor[indiceMelhor]);
            ++stats.trocas;
        }
    }
    return stats;
}

namespace detalhe_ordenacao {

template <typename T, typename Comparador>
void intercalar(std::vector<T>& vetor, std::vector<T>& auxiliar,
                size_t esquerda, size_t meio, size_t direita,
                Comparador& comp, EstatisticasOrdenacao& stats) {
    size_t i = esquerda;
    size_t j = meio + 1;
    size_t k = esquerda;

    while (i <= meio && j <= direita) {
        ++stats.comparacoes;
        if (comp(vetor[j], vetor[i])) {
            auxiliar[k++] = vetor[j++];
        } else {
            auxiliar[k++] = vetor[i++];
        }
        ++stats.trocas;
    }
    while (i <= meio) {
        auxiliar[k++] = vetor[i++];
        ++stats.trocas;
    }
    while (j <= direita) {
        auxiliar[k++] = vetor[j++];
        ++stats.trocas;
    }
    for (size_t idx = esquerda; idx <= direita; ++idx) {
        vetor[idx] = auxiliar[idx];
    }
}

template <typename T, typename Comparador>
void mergeSortRec(std::vector<T>& vetor, std::vector<T>& auxiliar,
                  size_t esquerda, size_t direita, Comparador& comp,
                  EstatisticasOrdenacao& stats) {
    if (esquerda >= direita) {
        return;
    }
    const size_t meio = esquerda + (direita - esquerda) / 2;
    mergeSortRec(vetor, auxiliar, esquerda, meio, comp, stats);
    mergeSortRec(vetor, auxiliar, meio + 1, direita, comp, stats);
    intercalar(vetor, auxiliar, esquerda, meio, direita, comp, stats);
}

template <typename T, typename Comparador>
size_t medianaDeTres(std::vector<T>& vetor, size_t esquerda, size_t direita,
                     Comparador& comp, EstatisticasOrdenacao& stats) {
    const size_t meio = esquerda + (direita - esquerda) / 2;
    ++stats.comparacoes;
    if (comp(vetor[meio], vetor[esquerda])) {
        std::swap(vetor[esquerda], vetor[meio]);
        ++stats.trocas;
    }
    ++stats.comparacoes;
    if (comp(vetor[direita], vetor[esquerda])) {
        std::swap(vetor[esquerda], vetor[direita]);
        ++stats.trocas;
    }
    ++stats.comparacoes;
    if (comp(vetor[direita], vetor[meio])) {
        std::swap(vetor[meio], vetor[direita]);
        ++stats.trocas;
    }
    return meio;
}

template <typename T, typename Comparador>
size_t particionar(std::vector<T>& vetor, size_t esquerda, size_t direita,
                   Comparador& comp, EstatisticasOrdenacao& stats) {
    const size_t indicePivo = medianaDeTres(vetor, esquerda, direita, comp, stats);
    std::swap(vetor[indicePivo], vetor[direita]);
    ++stats.trocas;
    const T pivo = vetor[direita];

    size_t i = esquerda;
    for (size_t j = esquerda; j < direita; ++j) {
        ++stats.comparacoes;
        if (comp(vetor[j], pivo)) {
            if (i != j) {
                std::swap(vetor[i], vetor[j]);
                ++stats.trocas;
            }
            ++i;
        }
    }
    if (i != direita) {
        std::swap(vetor[i], vetor[direita]);
        ++stats.trocas;
    }
    return i;
}

template <typename T, typename Comparador>
void quickSortRec(std::vector<T>& vetor, size_t esquerda, size_t direita,
                  Comparador& comp, EstatisticasOrdenacao& stats) {
    if (esquerda >= direita) {
        return;
    }
    const size_t pivo = particionar(vetor, esquerda, direita, comp, stats);
    if (pivo > esquerda) {
        quickSortRec(vetor, esquerda, pivo - 1, comp, stats);
    }
    if (pivo + 1 < direita) {
        quickSortRec(vetor, pivo + 1, direita, comp, stats);
    }
}

}  // namespace detalhe_ordenacao

// Merge Sort: O(n log n) em todos os casos, estavel, espaco O(n).
template <typename T, typename Comparador = MenorPadrao<T>>
EstatisticasOrdenacao mergeSort(std::vector<T>& vetor,
                                Comparador comp = Comparador()) {
    EstatisticasOrdenacao stats{};
    if (vetor.size() <= 1) {
        return stats;
    }
    std::vector<T> auxiliar(vetor.size());
    detalhe_ordenacao::mergeSortRec(vetor, auxiliar, 0, vetor.size() - 1, comp, stats);
    return stats;
}

// Quick Sort (mediana de tres): O(n log n) medio, O(n^2) pior caso, in-place O(log n) pilha.
template <typename T, typename Comparador = MenorPadrao<T>>
EstatisticasOrdenacao quickSort(std::vector<T>& vetor,
                                Comparador comp = Comparador()) {
    EstatisticasOrdenacao stats{};
    if (vetor.size() <= 1) {
        return stats;
    }
    detalhe_ordenacao::quickSortRec(vetor, 0, vetor.size() - 1, comp, stats);
    return stats;
}

}  // namespace aed

#endif  // AED_ORDENACAO_HPP
