#ifndef AED_FILA_CIRCULAR_HPP
#define AED_FILA_CIRCULAR_HPP

#include <cstddef>
#include <stdexcept>
#include <vector>

namespace aed {

template <typename T>
class FilaCircular {
public:
    explicit FilaCircular(size_t capacidade)
        : dados_(nullptr),
          capacidade_(capacidade),
          inicio_(0),
          fim_(0),
          tamanho_(0) {
        if (capacidade_ == 0) {
            throw std::invalid_argument("FilaCircular: capacidade deve ser maior que zero");
        }
        dados_ = new T[capacidade_];
    }

    ~FilaCircular() {
        delete[] dados_;
    }

    FilaCircular(const FilaCircular&) = delete;
    FilaCircular& operator=(const FilaCircular&) = delete;

    // Enfileira em O(1). Retorna false se a fila estiver cheia.
    bool enfileirar(const T& valor) {
        if (estaCheia()) {
            return false;
        }
        dados_[fim_] = valor;
        fim_ = (fim_ + 1) % capacidade_;
        ++tamanho_;
        return true;
    }

    // Enfileira em O(1) descartando o elemento mais antigo quando cheia (janela deslizante).
    void sobrescrever(const T& valor) {
        if (estaCheia()) {
            inicio_ = (inicio_ + 1) % capacidade_;
            --tamanho_;
        }
        dados_[fim_] = valor;
        fim_ = (fim_ + 1) % capacidade_;
        ++tamanho_;
    }

    // Desenfileira em O(1). Lanca excecao se vazia.
    T desenfileirar() {
        if (estaVazia()) {
            throw std::out_of_range("FilaCircular vazia: desenfileirar");
        }
        T valor = dados_[inicio_];
        inicio_ = (inicio_ + 1) % capacidade_;
        --tamanho_;
        return valor;
    }

    // Tenta desenfileirar em O(1) sem lancar excecao.
    bool tentarDesenfileirar(T& destino) {
        if (estaVazia()) {
            return false;
        }
        destino = dados_[inicio_];
        inicio_ = (inicio_ + 1) % capacidade_;
        --tamanho_;
        return true;
    }

    const T& espiar() const {
        if (estaVazia()) {
            throw std::out_of_range("FilaCircular vazia: espiar");
        }
        return dados_[inicio_];
    }

    const T& ultimo() const {
        if (estaVazia()) {
            throw std::out_of_range("FilaCircular vazia: ultimo");
        }
        const size_t indiceUltimo = (fim_ + capacidade_ - 1) % capacidade_;
        return dados_[indiceUltimo];
    }

    std::vector<T> paraVetor() const {
        std::vector<T> resultado;
        resultado.reserve(tamanho_);
        for (size_t i = 0; i < tamanho_; ++i) {
            resultado.push_back(dados_[(inicio_ + i) % capacidade_]);
        }
        return resultado;
    }

    void limpar() {
        inicio_ = 0;
        fim_ = 0;
        tamanho_ = 0;
    }

    size_t tamanho() const {
        return tamanho_;
    }

    size_t capacidade() const {
        return capacidade_;
    }

    bool estaVazia() const {
        return tamanho_ == 0;
    }

    bool estaCheia() const {
        return tamanho_ == capacidade_;
    }

private:
    T* dados_;
    size_t capacidade_;
    size_t inicio_;
    size_t fim_;
    size_t tamanho_;
};

}  // namespace aed

#endif  // AED_FILA_CIRCULAR_HPP
