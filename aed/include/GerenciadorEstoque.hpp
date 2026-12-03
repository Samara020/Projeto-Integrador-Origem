#ifndef AED_GERENCIADOR_ESTOQUE_HPP
#define AED_GERENCIADOR_ESTOQUE_HPP

#include <cstddef>
#include <optional>
#include <string>
#include <vector>

#include "ArvoreBinariaBusca.hpp"
#include "BuscaBinaria.hpp"
#include "Fila.hpp"
#include "ListaEncadeada.hpp"
#include "Pilha.hpp"
#include "TabelaHash.hpp"

namespace aed {

enum class TipoOperacao {
    BAIXA,
    REPOSICAO,
    REMOCAO
};

struct ItemEstoque {
    std::string id;
    std::string produtoId;
    std::string nome;
    int quantidade;
    int prioridadeSaida;
    std::string validade;  // ISO 8601, vazio = sem validade
};

struct ComparadorCatalogo {
    bool operator()(const ItemEstoque& a, const ItemEstoque& b) const;
};

struct PedidoRequisicao {
    std::string id;
    std::string produtoId;
    int quantidade;
};

struct OperacaoHistorico {
    std::string id;
    TipoOperacao tipo;
    std::string produtoId;
    int quantidade;
    int anterior;
    int atual;
    std::optional<ItemEstoque> itemRemovido;
};

enum class StatusProcessamentoPedido {
    PROCESSADO,
    FILA_VAZIA,
    PRODUTO_INEXISTENTE,
    ESTOQUE_INSUFICIENTE
};

struct ResultadoProcessamentoPedido {
    StatusProcessamentoPedido status;
    std::optional<PedidoRequisicao> pedido;
};

class GerenciadorEstoque {
public:
    GerenciadorEstoque();

    void cadastrarProduto(const ItemEstoque& item);

    bool removerProduto(const std::string& produtoId);

    void solicitarPedido(const PedidoRequisicao& pedido);

    PedidoRequisicao processarProximoPedido();

    ResultadoProcessamentoPedido processarProximoPedidoComStatus();

    bool darBaixaEstoque(const std::string& produtoId, int quantidade);

    bool reporEstoque(const std::string& produtoId, int quantidade);

    bool desfazerUltimaOperacao();

    std::optional<ItemEstoque> consultarPorCodigo(
        const std::string& produtoId) const;

    std::optional<ItemEstoque> buscarPorNomeABB(const std::string& nome) const;

    std::optional<ItemEstoque> buscarPorNomeBinaria(
        const std::string& nome) const;

    std::vector<ItemEstoque> listarEstoque() const;

    std::vector<PedidoRequisicao> listarFilaPedidos() const;

    size_t totalOperacoesHistorico() const;

private:
    ListaEncadeada<ItemEstoque> estoque_;
    Fila<PedidoRequisicao> pedidos_;
    Pilha<OperacaoHistorico> historico_;
    TabelaHash<std::string, ItemEstoque> indicePorCodigo_;
    ArvoreBinariaBusca<ItemEstoque, ComparadorCatalogo> catalogoABB_;
    std::vector<ItemEstoque> catalogoOrdenadoPorNome_;
    size_t proximoIdHistorico_;

    static bool compararPadrao(const ItemEstoque& a, const ItemEstoque& b);

    void registrarOperacao(TipoOperacao tipo, const std::string& produtoId,
                           int quantidade, int anterior, int atual);

    void inserirItem(const ItemEstoque& item);

    void removerDosIndices(const ItemEstoque& item);

    void atualizarItem(const ItemEstoque& anterior, const ItemEstoque& atual);
};

}  // namespace aed

#endif  // AED_GERENCIADOR_ESTOQUE_HPP
