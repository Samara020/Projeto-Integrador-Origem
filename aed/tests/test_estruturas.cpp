#include <cassert>
#include <iostream>
#include <string>
#include <vector>

#include "Fila.hpp"
#include "GerenciadorEstoque.hpp"
#include "ListaEncadeada.hpp"
#include "Pilha.hpp"

using namespace aed;

void testeListaVazia() {
    ListaEncadeada<int> l;
    assert(l.tamanho() == 0u);
    assert(l.estaVazia());
    assert(l.paraVetor().empty());
    bool lancou = false;
    try {
        l.removerDoInicio();
    } catch (const std::out_of_range&) {
        lancou = true;
    }
    assert(lancou);
    lancou = false;
    try {
        l.removerDoFim();
    } catch (const std::out_of_range&) {
        lancou = true;
    }
    assert(lancou);
    lancou = false;
    try {
        l.obter(0);
    } catch (const std::out_of_range&) {
        lancou = true;
    }
    assert(lancou);
}

void testeListaAdicaoRemocao() {
    ListaEncadeada<int> l;
    l.adicionarNoFim(1);
    l.adicionarNoFim(2);
    l.adicionarNoInicio(0);
    assert(l.tamanho() == 3u);
    assert(l.obter(0) == 0);
    assert(l.obter(1) == 1);
    assert(l.obter(2) == 2);
    assert(l.removerDoInicio() == 0);
    assert(l.removerDoFim() == 2);
    assert(l.tamanho() == 1u);
    assert(l.obter(0) == 1);
    l.limpar();
    assert(l.tamanho() == 0u);
    assert(l.estaVazia());
    assert(l.paraVetor().empty());
}

void testeListaInserirOrdenado() {
    ListaEncadeada<int> l;
    auto comp = [](int a, int b) { return a < b; };
    l.inserirOrdenado(5, comp);
    l.inserirOrdenado(3, comp);
    l.inserirOrdenado(7, comp);
    l.inserirOrdenado(4, comp);
    assert(l.tamanho() == 4u);
    assert(l.obter(0) == 3);
    assert(l.obter(1) == 4);
    assert(l.obter(2) == 5);
    assert(l.obter(3) == 7);
    std::vector<int> v = l.paraVetor();
    assert(v.size() == 4u);
    assert(v[0] == 3 && v[1] == 4 && v[2] == 5 && v[3] == 7);

    // ordenacao por prioridade (menor primeiro)
    struct Item {
        std::string nome;
        int prioridade;
    };
    ListaEncadeada<Item> li;
    auto compItem = [](const Item& a, const Item& b) {
        return a.prioridade < b.prioridade;
    };
    li.inserirOrdenado({"baixa", 5}, compItem);
    li.inserirOrdenado({"alta", 1}, compItem);
    li.inserirOrdenado({"media", 3}, compItem);
    assert(li.obter(0).nome == "alta");
    assert(li.obter(1).nome == "media");
    assert(li.obter(2).nome == "baixa");
}

void testeFilaVazia() {
    Fila<int> f;
    assert(f.estaVazia());
    assert(f.tamanho() == 0u);
    assert(f.paraVetor().empty());
    bool lancou = false;
    try {
        f.desenfileirar();
    } catch (const std::out_of_range&) {
        lancou = true;
    }
    assert(lancou);
    lancou = false;
    try {
        f.espiar();
    } catch (const std::out_of_range&) {
        lancou = true;
    }
    assert(lancou);
}

void testeFilaFIFO() {
    Fila<std::string> f;
    f.enfileirar("a");
    f.enfileirar("b");
    f.enfileirar("c");
    assert(f.tamanho() == 3u);
    assert(f.espiar() == "a");
    assert(f.desenfileirar() == "a");
    assert(f.desenfileirar() == "b");
    assert(f.tamanho() == 1u);
    assert(f.desenfileirar() == "c");
    assert(f.estaVazia());
    assert(f.paraVetor().empty());
}

void testePilhaVazia() {
    Pilha<int> p;
    assert(p.estaVazia());
    assert(p.tamanho() == 0u);
    bool lancou = false;
    try {
        p.desempilhar();
    } catch (const std::out_of_range&) {
        lancou = true;
    }
    assert(lancou);
    lancou = false;
    try {
        p.topo();
    } catch (const std::out_of_range&) {
        lancou = true;
    }
    assert(lancou);
}

void testePilhaLIFO() {
    Pilha<int> p;
    p.empilhar(1);
    p.empilhar(2);
    p.empilhar(3);
    assert(p.tamanho() == 3u);
    assert(p.topo() == 3);
    assert(p.desempilhar() == 3);
    assert(p.desempilhar() == 2);
    assert(p.tamanho() == 1u);
    assert(p.desempilhar() == 1);
    assert(p.estaVazia());
    assert(p.paraVetor().empty());
}

void testeGerenciadorEstoque() {
    GerenciadorEstoque g;
    assert(g.totalOperacoesHistorico() == 0u);
    assert(g.listarEstoque().empty());
    assert(g.listarFilaPedidos().empty());

    // cadastra produtos (ordenado por prioridadeSaida/validade)
    g.cadastrarProduto({"1", "p1", "Bordado", 10, 2, "2027-01-01"});
    g.cadastrarProduto({"2", "p2", "Renda", 5, 1, "2026-12-01"});
    g.cadastrarProduto({"3", "p3", "Tricot", 8, 1, "2026-11-01"});
    assert(g.listarEstoque().size() == 3u);
    std::vector<ItemEstoque> est = g.listarEstoque();
    assert(est[0].produtoId == "p3");  // prioridade 1, validade mais antiga
    assert(est[1].produtoId == "p2");  // prioridade 1
    assert(est[2].produtoId == "p1");  // prioridade 2

    // atualiza produto existente
    g.cadastrarProduto({"2", "p2", "Renda Atualizada", 20, 1, "2026-12-01"});
    assert(g.listarEstoque().size() == 3u);
    est = g.listarEstoque();
    for (const auto& e : est) {
        if (e.produtoId == "p2") {
            assert(e.nome == "Renda Atualizada");
            assert(e.quantidade == 20);
        }
    }

    // fila de pedidos
    g.solicitarPedido({"pd1", "p1", 3});
    g.solicitarPedido({"pd2", "p2", 2});
    assert(g.listarFilaPedidos().size() == 2u);
    assert(g.totalOperacoesHistorico() == 0u);

    // processa proximo pedido (FIFO): pd1 baixa p1 de 10 para 7
    PedidoRequisicao ped = g.processarProximoPedido();
    assert(ped.id == "pd1");
    assert(g.listarFilaPedidos().size() == 1u);
    est = g.listarEstoque();
    for (const auto& e : est) {
        if (e.produtoId == "p1") {
            assert(e.quantidade == 7);
        }
    }
    // processa pd2: baixa p2 de 20 para 18
    ped = g.processarProximoPedido();
    assert(ped.id == "pd2");
    assert(g.listarFilaPedidos().empty());
    // fila vazia lança
    bool lancou = false;
    try {
        g.processarProximoPedido();
    } catch (const std::out_of_range&) {
        lancou = true;
    }
    assert(lancou);

    // darBaixaEstoque
    assert(g.darBaixaEstoque("p1", 4) == true);   // 7 -> 3
    assert(g.darBaixaEstoque("p1", 100) == false); // insuficiente
    assert(g.darBaixaEstoque("inexistente", 1) == false);
    assert(g.darBaixaEstoque("p1", 0) == false);

    // reporEstoque
    assert(g.reporEstoque("p1", 5) == true);   // 3 -> 8
    assert(g.reporEstoque("inexistente", 1) == false);
    assert(g.reporEstoque("p1", 0) == false);
    assert(g.totalOperacoesHistorico() == 4u);

    // desfazerUltimaOperacao (LIFO): repor5 -> p1 8->3
    assert(g.desfazerUltimaOperacao() == true);
    est = g.listarEstoque();
    for (const auto& e : est) {
        if (e.produtoId == "p1") {
            assert(e.quantidade == 3);
        }
    }
    assert(g.totalOperacoesHistorico() == 3u);

    // desfaz baixa4 -> p1 3->7
    assert(g.desfazerUltimaOperacao() == true);
    est = g.listarEstoque();
    for (const auto& e : est) {
        if (e.produtoId == "p1") {
            assert(e.quantidade == 7);
        }
    }
    assert(g.totalOperacoesHistorico() == 2u);

    // desfaz pd2 baixa2 -> p2 18->20
    assert(g.desfazerUltimaOperacao() == true);
    est = g.listarEstoque();
    for (const auto& e : est) {
        if (e.produtoId == "p2") {
            assert(e.quantidade == 20);
        }
    }
    assert(g.totalOperacoesHistorico() == 1u);

    // desfaz pd1 baixa3 -> p1 7->10
    assert(g.desfazerUltimaOperacao() == true);
    est = g.listarEstoque();
    for (const auto& e : est) {
        if (e.produtoId == "p1") {
            assert(e.quantidade == 10);
        }
    }
    assert(g.totalOperacoesHistorico() == 0u);

    // sem mais operacoes
    assert(g.desfazerUltimaOperacao() == false);
}

void testeGerenciadorAtualizaOrdenacaoEIndices() {
    GerenciadorEstoque g;
    g.cadastrarProduto({"1", "p1", "Vaso", 4, 2, "2027-01-01"});
    g.cadastrarProduto({"2", "p2", "Renda", 3, 1, "2026-12-01"});
    g.cadastrarProduto({"3", "p3", "Toalha", 5, 1, "2027-12-01"});

    g.cadastrarProduto({"1", "p1", "Vaso Atualizado", 7, 0, "2027-01-01"});
    auto estoque = g.listarEstoque();
    assert(estoque.size() == 3u);
    assert(estoque[0].produtoId == "p1");
    assert(estoque[0].nome == "Vaso Atualizado");
    assert(estoque[0].quantidade == 7);

    const auto porCodigo = g.consultarPorCodigo("p1");
    assert(porCodigo && porCodigo->nome == "Vaso Atualizado");
    assert(porCodigo->prioridadeSaida == 0);
    assert(!g.consultarPorCodigo("inexistente"));
    assert(!g.buscarPorNomeABB("Vaso"));
    assert(g.buscarPorNomeABB("Vaso Atualizado")->produtoId == "p1");
    assert(g.buscarPorNomeBinaria("Vaso Atualizado")->produtoId == "p1");
    assert(!g.buscarPorNomeBinaria("inexistente"));

    g.cadastrarProduto({"3", "p3", "Toalha", 5, 1, "2026-01-01"});
    estoque = g.listarEstoque();
    assert(estoque[1].produtoId == "p3");
    assert(estoque[2].produtoId == "p2");

    assert(g.reporEstoque("p1", 2));
    assert(g.consultarPorCodigo("p1")->quantidade == 9);
    assert(g.buscarPorNomeABB("Vaso Atualizado")->quantidade == 9);
    assert(g.buscarPorNomeBinaria("Vaso Atualizado")->quantidade == 9);
    assert(g.desfazerUltimaOperacao());
    assert(g.consultarPorCodigo("p1")->quantidade == 7);
    assert(g.buscarPorNomeABB("Vaso Atualizado")->quantidade == 7);
    assert(g.buscarPorNomeBinaria("Vaso Atualizado")->quantidade == 7);
}

void testeRemocaoEUndoSincronizamIndices() {
    GerenciadorEstoque g;
    g.cadastrarProduto({"1", "p1", "Xilogravura", 5, 1, ""});
    assert(g.removerProduto("p1"));
    assert(g.listarEstoque().empty());
    assert(!g.consultarPorCodigo("p1"));
    assert(!g.buscarPorNomeABB("Xilogravura"));
    assert(!g.buscarPorNomeBinaria("Xilogravura"));
    assert(g.totalOperacoesHistorico() == 1u);

    assert(g.desfazerUltimaOperacao());
    assert(g.listarEstoque().size() == 1u);
    assert(g.consultarPorCodigo("p1")->quantidade == 5);
    assert(g.buscarPorNomeABB("Xilogravura")->produtoId == "p1");
    assert(g.buscarPorNomeBinaria("Xilogravura")->produtoId == "p1");
    assert(g.totalOperacoesHistorico() == 0u);
    assert(!g.removerProduto("inexistente"));
}

void testeFalhaProcessamentoPreservaFila() {
    GerenciadorEstoque g;
    g.solicitarPedido({"pd1", "inexistente", 1});
    auto resultado = g.processarProximoPedidoComStatus();
    assert(resultado.status == StatusProcessamentoPedido::PRODUTO_INEXISTENTE);
    assert(resultado.pedido && resultado.pedido->id == "pd1");
    assert(g.listarFilaPedidos().size() == 1u);
    assert(g.totalOperacoesHistorico() == 0u);

    g.cadastrarProduto({"1", "p1", "Peça única", 1, 1, ""});
    resultado = g.processarProximoPedidoComStatus();
    assert(resultado.status == StatusProcessamentoPedido::PRODUTO_INEXISTENTE);
    assert(g.listarFilaPedidos().size() == 1u);

    GerenciadorEstoque estoque;
    estoque.cadastrarProduto({"1", "p1", "Peça única", 1, 1, ""});
    estoque.solicitarPedido({"pd2", "p1", 2});
    resultado = estoque.processarProximoPedidoComStatus();
    assert(resultado.status == StatusProcessamentoPedido::ESTOQUE_INSUFICIENTE);
    assert(estoque.listarFilaPedidos().size() == 1u);
    assert(estoque.consultarPorCodigo("p1")->quantidade == 1);
    assert(estoque.totalOperacoesHistorico() == 0u);

    assert(estoque.reporEstoque("p1", 1));
    resultado = estoque.processarProximoPedidoComStatus();
    assert(resultado.status == StatusProcessamentoPedido::PROCESSADO);
    assert(resultado.pedido && resultado.pedido->id == "pd2");
    assert(estoque.listarFilaPedidos().empty());
    assert(estoque.consultarPorCodigo("p1")->quantidade == 0);

    resultado = estoque.processarProximoPedidoComStatus();
    assert(resultado.status == StatusProcessamentoPedido::FILA_VAZIA);
}

int main() {
    testeListaVazia();
    testeListaAdicaoRemocao();
    testeListaInserirOrdenado();
    testeFilaVazia();
    testeFilaFIFO();
    testePilhaVazia();
    testePilhaLIFO();
    testeGerenciadorEstoque();
    testeGerenciadorAtualizaOrdenacaoEIndices();
    testeRemocaoEUndoSincronizamIndices();
    testeFalhaProcessamentoPreservaFila();
    std::cout << "Todos os testes AED passaram com sucesso." << std::endl;
    return 0;
}
