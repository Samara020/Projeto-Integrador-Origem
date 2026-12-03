#include <algorithm>
#include <chrono>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <random>
#include <string>
#include <vector>

#include "ArvoreBinariaBusca.hpp"
#include "BuscaBinaria.hpp"
#include "Fila.hpp"
#include "ListaEncadeada.hpp"
#include "Pilha.hpp"
#include "TabelaHash.hpp"

using namespace aed;

struct ProdutoSintetico {
    int id;
    std::string codigo;

    bool operator<(const ProdutoSintetico& outro) const {
        return id < outro.id;
    }
};

struct Metricas {
    double hashInsercaoMs = 0;
    double hashBuscaMs = 0;
    double abbInsercaoMs = 0;
    double abbBuscaMs = 0;
    double buscaBinariaMs = 0;
    double comparacoesBinarias = 0;
    double listaBuscaMs = -1;
    double filaMs = 0;
    double pilhaMs = 0;
};

struct Resumo {
    double media;
    double desvioPadrao;
};

constexpr int AQUECIMENTOS = 3;
constexpr int REPETICOES = 10;
volatile std::size_t checksumBenchmark = 0;

std::vector<ProdutoSintetico> gerarProdutos(int quantidade) {
    std::vector<ProdutoSintetico> produtos;
    produtos.reserve(static_cast<std::size_t>(quantidade));
    for (int i = 1; i <= quantidade; ++i) {
        produtos.push_back({
            i,
            "PRD-" + std::to_string(i),
        });
    }
    return produtos;
}

template <typename Funcao>
double medir(Funcao funcao) {
    const auto inicio = std::chrono::steady_clock::now();
    funcao();
    const auto fim = std::chrono::steady_clock::now();
    return std::chrono::duration<double, std::milli>(fim - inicio).count();
}

Metricas executarVolume(int quantidade, unsigned int semente) {
    const auto produtos = gerarProdutos(quantidade);
    const int quantidadeBuscas = std::min(100, quantidade);
    std::vector<ProdutoSintetico> amostras;
    amostras.reserve(static_cast<std::size_t>(quantidadeBuscas));
    for (int i = 0; i < quantidadeBuscas; ++i) {
        const int indice = quantidadeBuscas == 1
                               ? 0
                               : (i * (quantidade - 1)) / quantidadeBuscas;
        amostras.push_back(produtos[static_cast<std::size_t>(indice)]);
    }

    Metricas metricas;
    TabelaHash<std::string, ProdutoSintetico> tabela(
        static_cast<std::size_t>(std::max(16, quantidade / 2)));
    metricas.hashInsercaoMs = medir([&] {
        for (const auto& produto : produtos) {
            tabela.inserir(produto.codigo, produto);
        }
    });

    metricas.hashBuscaMs = medir([&] {
        for (const auto& amostra : amostras) {
            ProdutoSintetico encontrado{};
            if (tabela.buscar(amostra.codigo, encontrado)) {
                checksumBenchmark += static_cast<std::size_t>(encontrado.id);
            }
        }
    });

    auto produtosEmbaralhados = produtos;
    std::mt19937 gerador(semente);
    std::shuffle(produtosEmbaralhados.begin(), produtosEmbaralhados.end(),
                 gerador);
    ArvoreBinariaBusca<ProdutoSintetico> abb;
    metricas.abbInsercaoMs = medir([&] {
        for (const auto& produto : produtosEmbaralhados) {
            abb.inserir(produto);
        }
    });

    metricas.abbBuscaMs = medir([&] {
        for (const auto& amostra : amostras) {
            ProdutoSintetico encontrado{};
            if (abb.buscar(amostra, encontrado)) {
                checksumBenchmark += static_cast<std::size_t>(encontrado.id);
            }
        }
    });

    metricas.buscaBinariaMs = medir([&] {
        int comparacoes = 0;
        for (const auto& amostra : amostras) {
            const auto resultado = buscaBinaria(
                produtos, amostra.id,
                [](const ProdutoSintetico& produto, int id) {
                    if (produto.id < id) return -1;
                    if (produto.id > id) return 1;
                    return 0;
                });
            comparacoes += resultado.comparacoes;
            if (resultado.encontrado) {
                checksumBenchmark += static_cast<std::size_t>(
                    produtos[static_cast<std::size_t>(resultado.index)].id);
            }
        }
        metricas.comparacoesBinarias =
            static_cast<double>(comparacoes) / quantidadeBuscas;
    });

    if (quantidade <= 10000) {
        ListaEncadeada<ProdutoSintetico> lista;
        for (const auto& produto : produtos) {
            lista.adicionarNoFim(produto);
        }
        const auto itensLista = lista.paraVetor();
        metricas.listaBuscaMs = medir([&] {
            for (const auto& amostra : amostras) {
                const auto encontrado = std::find_if(
                    itensLista.begin(), itensLista.end(),
                    [&amostra](const ProdutoSintetico& produto) {
                        return produto.codigo == amostra.codigo;
                    });
                if (encontrado != itensLista.end()) {
                    checksumBenchmark +=
                        static_cast<std::size_t>(encontrado->id);
                }
            }
        });
    }

    Fila<ProdutoSintetico> fila;
    metricas.filaMs = medir([&] {
        for (const auto& produto : produtos) {
            fila.enfileirar(produto);
        }
        while (!fila.estaVazia()) {
            checksumBenchmark +=
                static_cast<std::size_t>(fila.desenfileirar().id);
        }
    });

    Pilha<ProdutoSintetico> pilha;
    metricas.pilhaMs = medir([&] {
        for (const auto& produto : produtos) {
            pilha.empilhar(produto);
        }
        while (!pilha.estaVazia()) {
            checksumBenchmark +=
                static_cast<std::size_t>(pilha.desempilhar().id);
        }
    });

    return metricas;
}

Resumo resumir(const std::vector<double>& valores) {
    double soma = 0;
    for (const double valor : valores) {
        soma += valor;
    }
    const double media = soma / static_cast<double>(valores.size());
    double somaQuadrados = 0;
    for (const double valor : valores) {
        somaQuadrados += (valor - media) * (valor - media);
    }
    const double variancia =
        somaQuadrados / static_cast<double>(valores.size() - 1);
    return {media, std::sqrt(variancia)};
}

void imprimirResumo(const char* nome, const std::vector<double>& valores,
                    int largura = 26) {
    const Resumo resumo = resumir(valores);
    std::cout << std::left << std::setw(largura) << nome << std::right
              << std::fixed << std::setprecision(3) << std::setw(10)
              << resumo.media << " +/- " << std::setw(9)
              << resumo.desvioPadrao << '\n';
}

int main() {
    const std::vector<int> volumes = {100, 1000, 10000, 50000, 100000};
    std::cout << "Benchmark AED C++ | " << AQUECIMENTOS
              << " aquecimentos + " << REPETICOES << " repeticoes medidas\n";

    for (const int quantidade : volumes) {
        for (int i = 0; i < AQUECIMENTOS; ++i) {
            (void)executarVolume(quantidade,
                                static_cast<unsigned int>(12345 + i));
        }

        std::vector<Metricas> rodadas;
        rodadas.reserve(REPETICOES);
        for (int i = 0; i < REPETICOES; ++i) {
            rodadas.push_back(executarVolume(
                quantidade, static_cast<unsigned int>(12345 + i)));
        }

        std::vector<double> hashInsercao, hashBusca, abbInsercao, abbBusca;
        std::vector<double> buscaBinaria, comparacoes, listaBusca, fila, pilha;
        for (const auto& rodada : rodadas) {
            hashInsercao.push_back(rodada.hashInsercaoMs);
            hashBusca.push_back(rodada.hashBuscaMs);
            abbInsercao.push_back(rodada.abbInsercaoMs);
            abbBusca.push_back(rodada.abbBuscaMs);
            buscaBinaria.push_back(rodada.buscaBinariaMs);
            comparacoes.push_back(rodada.comparacoesBinarias);
            if (rodada.listaBuscaMs >= 0) {
                listaBusca.push_back(rodada.listaBuscaMs);
            }
            fila.push_back(rodada.filaMs);
            pilha.push_back(rodada.pilhaMs);
        }

        std::cout << "\nN = " << quantidade
                  << " (tempos: media +/- desvio padrao em ms; comparacoes sem unidade)\n";
        imprimirResumo("Hash insercao", hashInsercao);
        imprimirResumo("Hash busca (100)", hashBusca);
        imprimirResumo("ABB insercao", abbInsercao);
        imprimirResumo("ABB busca (100)", abbBusca);
        imprimirResumo("Busca binaria (100)", buscaBinaria);
        imprimirResumo("Comparacoes binarias", comparacoes);
        if (!listaBusca.empty()) {
            imprimirResumo("Lista linear (100)", listaBusca);
        } else {
            std::cout << std::left << std::setw(26) << "Lista linear (100)"
                      << "nao medida para N > 10000\n";
        }
        imprimirResumo("Fila enfileira/remove", fila);
        imprimirResumo("Pilha empilha/desempilha", pilha);
    }

    std::cout << "\nChecksum: " << checksumBenchmark << '\n';
    return 0;
}
