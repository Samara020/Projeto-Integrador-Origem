#ifndef ORIGEM_AED_BUSCA_SEQUENCIAL_HPP
#define ORIGEM_AED_BUSCA_SEQUENCIAL_HPP

#include <vector>
#include "BuscaBinaria.hpp"

// Busca Sequencial (Linear): O(1) melhor caso, O(n) caso medio e pior caso.
template <typename T, typename K = T, typename Comparador = ComparadorTresVias<T, K>>
ResultadoBusca<T, K> buscaSequencial(
    const std::vector<T>& array,
    const K& chave,
    Comparador comp = Comparador()) {
    int comparacoes = 0;
    for (int i = 0; i < static_cast<int>(array.size()); ++i) {
        ++comparacoes;
        if (comp(array[static_cast<std::size_t>(i)], chave) == 0) {
            return ResultadoBusca<T, K>{i, true, comparacoes};
        }
    }
    return ResultadoBusca<T, K>{-1, false, comparacoes};
}

#endif  // ORIGEM_AED_BUSCA_SEQUENCIAL_HPP
