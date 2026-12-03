#include "GerenciadorEstoque.hpp"

#include <algorithm>
#include <limits>
#include <stdexcept>

namespace aed {

bool ComparadorCatalogo::operator()(const ItemEstoque& a,
                                    const ItemEstoque& b) const {
    if (a.nome != b.nome) {
        return a.nome < b.nome;
    }
    return a.produtoId < b.produtoId;
}

GerenciadorEstoque::GerenciadorEstoque()
    : proximoIdHistorico_(1) {}

bool GerenciadorEstoque::compararPadrao(const ItemEstoque& a,
                                        const ItemEstoque& b) {
    if (a.prioridadeSaida != b.prioridadeSaida) {
        return a.prioridadeSaida < b.prioridadeSaida;
    }
    const bool aTemValidade = !a.validade.empty();
    const bool bTemValidade = !b.validade.empty();
    if (aTemValidade && bTemValidade) {
        return a.validade < b.validade;
    }
    return aTemValidade && !bTemValidade;
}

void GerenciadorEstoque::inserirItem(const ItemEstoque& item) {
    estoque_.inserirOrdenado(item, compararPadrao);
    indicePorCodigo_.inserir(item.produtoId, item);
    catalogoABB_.inserir(item);
    const auto posicao = std::lower_bound(
        catalogoOrdenadoPorNome_.begin(), catalogoOrdenadoPorNome_.end(), item,
        ComparadorCatalogo{});
    catalogoOrdenadoPorNome_.insert(posicao, item);
}

void GerenciadorEstoque::removerDosIndices(const ItemEstoque& item) {
    indicePorCodigo_.remover(item.produtoId);
    catalogoABB_.remover(item);
    const auto posicao = std::find_if(
        catalogoOrdenadoPorNome_.begin(), catalogoOrdenadoPorNome_.end(),
        [&item](const ItemEstoque& catalogado) {
            return catalogado.produtoId == item.produtoId;
        });
    if (posicao != catalogoOrdenadoPorNome_.end()) {
        catalogoOrdenadoPorNome_.erase(posicao);
    }
}

void GerenciadorEstoque::atualizarItem(const ItemEstoque& anterior,
                                       const ItemEstoque& atual) {
    removerDosIndices(anterior);
    indicePorCodigo_.inserir(atual.produtoId, atual);
    catalogoABB_.inserir(atual);
    const auto posicao = std::lower_bound(
        catalogoOrdenadoPorNome_.begin(), catalogoOrdenadoPorNome_.end(), atual,
        ComparadorCatalogo{});
    catalogoOrdenadoPorNome_.insert(posicao, atual);
}

void GerenciadorEstoque::cadastrarProduto(const ItemEstoque& item) {
    if (item.produtoId.empty()) {
        throw std::invalid_argument("Codigo do produto nao pode ser vazio");
    }
    if (item.quantidade < 0) {
        throw std::invalid_argument("Quantidade em estoque nao pode ser negativa");
    }
    const auto existente = consultarPorCodigo(item.produtoId);
    if (existente) {
        ItemEstoque atualizado = item;
        atualizado.id = existente->id;
        estoque_.removerPorCriterio([&item](const ItemEstoque& atual) {
            return atual.produtoId == item.produtoId;
        });
        removerDosIndices(*existente);
        inserirItem(atualizado);
        return;
    }
    inserirItem(item);
}

bool GerenciadorEstoque::removerProduto(const std::string& produtoId) {
    const auto item = consultarPorCodigo(produtoId);
    if (!item) {
        return false;
    }
    const bool removido = estoque_.removerPorCriterio(
        [&produtoId](const ItemEstoque& existente) {
            return existente.produtoId == produtoId;
        });
    if (!removido) {
        return false;
    }
    removerDosIndices(*item);

    OperacaoHistorico operacao{};
    operacao.id = std::to_string(proximoIdHistorico_++);
    operacao.tipo = TipoOperacao::REMOCAO;
    operacao.produtoId = produtoId;
    operacao.quantidade = item->quantidade;
    operacao.anterior = item->quantidade;
    operacao.atual = 0;
    operacao.itemRemovido = *item;
    historico_.empilhar(operacao);
    return true;
}

void GerenciadorEstoque::solicitarPedido(const PedidoRequisicao& pedido) {
    pedidos_.enfileirar(pedido);
}

ResultadoProcessamentoPedido
GerenciadorEstoque::processarProximoPedidoComStatus() {
    if (pedidos_.estaVazia()) {
        return {StatusProcessamentoPedido::FILA_VAZIA, std::nullopt};
    }

    const PedidoRequisicao pedido = pedidos_.espiar();
    const auto item = consultarPorCodigo(pedido.produtoId);
    if (!item) {
        return {StatusProcessamentoPedido::PRODUTO_INEXISTENTE, pedido};
    }
    if (pedido.quantidade <= 0 || item->quantidade < pedido.quantidade) {
        return {StatusProcessamentoPedido::ESTOQUE_INSUFICIENTE, pedido};
    }

    if (!darBaixaEstoque(pedido.produtoId, pedido.quantidade)) {
        return {StatusProcessamentoPedido::ESTOQUE_INSUFICIENTE, pedido};
    }
    pedidos_.desenfileirar();
    return {StatusProcessamentoPedido::PROCESSADO, pedido};
}

PedidoRequisicao GerenciadorEstoque::processarProximoPedido() {
    const ResultadoProcessamentoPedido resultado =
        processarProximoPedidoComStatus();
    switch (resultado.status) {
        case StatusProcessamentoPedido::PROCESSADO:
            return *resultado.pedido;
        case StatusProcessamentoPedido::FILA_VAZIA:
            throw std::out_of_range("Fila de pedidos vazia");
        case StatusProcessamentoPedido::PRODUTO_INEXISTENTE:
            throw std::runtime_error("Produto do pedido inexistente");
        case StatusProcessamentoPedido::ESTOQUE_INSUFICIENTE:
            throw std::runtime_error("Estoque insuficiente para o pedido");
    }
    throw std::logic_error("Status de processamento de pedido invalido");
}

bool GerenciadorEstoque::darBaixaEstoque(const std::string& produtoId,
                                         int quantidade) {
    if (quantidade <= 0) {
        return false;
    }
    const auto item = consultarPorCodigo(produtoId);
    if (!item || item->quantidade < quantidade) {
        return false;
    }

    ItemEstoque atualizado = *item;
    atualizado.quantidade -= quantidade;
    const bool encontrado = estoque_.modificarPorCriterio(
        [&produtoId](const ItemEstoque& existente) {
            return existente.produtoId == produtoId;
        },
        [&atualizado](ItemEstoque& existente) {
            existente.quantidade = atualizado.quantidade;
        });
    if (!encontrado) {
        return false;
    }
    atualizarItem(*item, atualizado);
    registrarOperacao(TipoOperacao::BAIXA, produtoId, quantidade,
                      item->quantidade, atualizado.quantidade);
    return true;
}

void GerenciadorEstoque::registrarOperacao(TipoOperacao tipo,
                                           const std::string& produtoId,
                                           int quantidade, int anterior,
                                           int atual) {
    OperacaoHistorico operacao{};
    operacao.id = std::to_string(proximoIdHistorico_++);
    operacao.tipo = tipo;
    operacao.produtoId = produtoId;
    operacao.quantidade = quantidade;
    operacao.anterior = anterior;
    operacao.atual = atual;
    historico_.empilhar(operacao);
}

bool GerenciadorEstoque::reporEstoque(const std::string& produtoId,
                                      int quantidade) {
    if (quantidade <= 0) {
        return false;
    }
    const auto item = consultarPorCodigo(produtoId);
    if (!item || item->quantidade < 0 ||
        quantidade > std::numeric_limits<int>::max() - item->quantidade) {
        return false;
    }

    ItemEstoque atualizado = *item;
    atualizado.quantidade += quantidade;
    const bool encontrado = estoque_.modificarPorCriterio(
        [&produtoId](const ItemEstoque& existente) {
            return existente.produtoId == produtoId;
        },
        [&atualizado](ItemEstoque& existente) {
            existente.quantidade = atualizado.quantidade;
        });
    if (!encontrado) {
        return false;
    }
    atualizarItem(*item, atualizado);
    registrarOperacao(TipoOperacao::REPOSICAO, produtoId, quantidade,
                      item->quantidade, atualizado.quantidade);
    return true;
}

bool GerenciadorEstoque::desfazerUltimaOperacao() {
    if (historico_.estaVazia()) {
        return false;
    }

    const OperacaoHistorico operacao = historico_.topo();
    if (operacao.tipo == TipoOperacao::REMOCAO) {
        if (!operacao.itemRemovido ||
            consultarPorCodigo(operacao.produtoId).has_value()) {
            return false;
        }
        inserirItem(*operacao.itemRemovido);
        historico_.desempilhar();
        return true;
    }

    const auto item = consultarPorCodigo(operacao.produtoId);
    if (!item) {
        return false;
    }
    ItemEstoque atualizado = *item;
    atualizado.quantidade = operacao.anterior;
    const bool encontrado = estoque_.modificarPorCriterio(
        [&operacao](const ItemEstoque& existente) {
            return existente.produtoId == operacao.produtoId;
        },
        [&atualizado](ItemEstoque& existente) {
            existente.quantidade = atualizado.quantidade;
        });
    if (!encontrado) {
        return false;
    }
    historico_.desempilhar();
    atualizarItem(*item, atualizado);
    return true;
}

std::optional<ItemEstoque> GerenciadorEstoque::consultarPorCodigo(
    const std::string& produtoId) const {
    ItemEstoque item{};
    if (!indicePorCodigo_.buscar(produtoId, item)) {
        return std::nullopt;
    }
    return item;
}

std::optional<ItemEstoque> GerenciadorEstoque::buscarPorNomeABB(
    const std::string& nome) const {
    ItemEstoque item{};
    const bool encontrado = catalogoABB_.buscar(
        nome, item, [](const ItemEstoque& catalogado, const std::string& chave) {
            if (catalogado.nome < chave) return -1;
            if (catalogado.nome > chave) return 1;
            return 0;
        });
    return encontrado ? std::optional<ItemEstoque>(item) : std::nullopt;
}

std::optional<ItemEstoque> GerenciadorEstoque::buscarPorNomeBinaria(
    const std::string& nome) const {
    const auto resultado = buscaBinaria(
        catalogoOrdenadoPorNome_, nome,
        [](const ItemEstoque& catalogado, const std::string& chave) {
            if (catalogado.nome < chave) return -1;
            if (catalogado.nome > chave) return 1;
            return 0;
        });
    if (!resultado.encontrado) {
        return std::nullopt;
    }
    return catalogoOrdenadoPorNome_[static_cast<std::size_t>(resultado.index)];
}

std::vector<ItemEstoque> GerenciadorEstoque::listarEstoque() const {
    return estoque_.paraVetor();
}

std::vector<PedidoRequisicao> GerenciadorEstoque::listarFilaPedidos() const {
    return pedidos_.paraVetor();
}

size_t GerenciadorEstoque::totalOperacoesHistorico() const {
    return historico_.tamanho();
}

}  // namespace aed
