#include "GerenciadorEstoque.hpp"

#include <charconv>
#include <cctype>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

struct ValorJson {
    std::string valor;
    bool texto = false;
    bool nulo = false;
};

using ObjetoJson = std::unordered_map<std::string, ValorJson>;

class LeitorJsonObjeto {
public:
    explicit LeitorJsonObjeto(const std::string& texto) : texto_(texto) {}

    ObjetoJson ler() {
        ObjetoJson campos;
        pularEspacos();
        exigir('{');
        pularEspacos();
        if (consumir('}')) {
            validarFim();
            return campos;
        }

        while (true) {
            pularEspacos();
            const std::string chave = lerString();
            pularEspacos();
            exigir(':');
            pularEspacos();
            const ValorJson valor = lerValorSimples();
            if (!campos.emplace(chave, valor).second) {
                throw std::invalid_argument("chave JSON duplicada");
            }
            pularEspacos();
            if (consumir('}')) {
                break;
            }
            exigir(',');
        }
        validarFim();
        return campos;
    }

private:
    const std::string& texto_;
    std::size_t posicao_ = 0;

    void pularEspacos() {
        while (posicao_ < texto_.size() &&
               std::isspace(static_cast<unsigned char>(texto_[posicao_]))) {
            ++posicao_;
        }
    }

    bool consumir(char esperado) {
        if (posicao_ < texto_.size() && texto_[posicao_] == esperado) {
            ++posicao_;
            return true;
        }
        return false;
    }

    void exigir(char esperado) {
        if (!consumir(esperado)) {
            throw std::invalid_argument("JSON malformado");
        }
    }

    static void anexarUtf8(std::string& saida, std::uint32_t ponto) {
        if (ponto <= 0x7f) {
            saida.push_back(static_cast<char>(ponto));
        } else if (ponto <= 0x7ff) {
            saida.push_back(static_cast<char>(0xc0 | (ponto >> 6)));
            saida.push_back(static_cast<char>(0x80 | (ponto & 0x3f)));
        } else if (ponto <= 0xffff) {
            saida.push_back(static_cast<char>(0xe0 | (ponto >> 12)));
            saida.push_back(static_cast<char>(0x80 | ((ponto >> 6) & 0x3f)));
            saida.push_back(static_cast<char>(0x80 | (ponto & 0x3f)));
        } else {
            saida.push_back(static_cast<char>(0xf0 | (ponto >> 18)));
            saida.push_back(static_cast<char>(0x80 | ((ponto >> 12) & 0x3f)));
            saida.push_back(static_cast<char>(0x80 | ((ponto >> 6) & 0x3f)));
            saida.push_back(static_cast<char>(0x80 | (ponto & 0x3f)));
        }
    }

    std::uint32_t lerHexadecimal() {
        if (texto_.size() - posicao_ < 4) {
            throw std::invalid_argument("escape unicode incompleto");
        }
        std::uint32_t valor = 0;
        for (int i = 0; i < 4; ++i) {
            const char caractere = texto_[posicao_++];
            valor <<= 4;
            if (caractere >= '0' && caractere <= '9') {
                valor |= static_cast<std::uint32_t>(caractere - '0');
            } else if (caractere >= 'a' && caractere <= 'f') {
                valor |= static_cast<std::uint32_t>(caractere - 'a' + 10);
            } else if (caractere >= 'A' && caractere <= 'F') {
                valor |= static_cast<std::uint32_t>(caractere - 'A' + 10);
            } else {
                throw std::invalid_argument("escape unicode invalido");
            }
        }
        return valor;
    }

    std::string lerString() {
        exigir('"');
        std::string resultado;
        while (posicao_ < texto_.size()) {
            const char caractere = texto_[posicao_++];
            if (caractere == '"') {
                return resultado;
            }
            if (static_cast<unsigned char>(caractere) < 0x20) {
                throw std::invalid_argument("caractere de controle em string JSON");
            }
            if (caractere != '\\') {
                resultado.push_back(caractere);
                continue;
            }
            if (posicao_ == texto_.size()) {
                break;
            }
            const char escape = texto_[posicao_++];
            switch (escape) {
                case '"': resultado.push_back('"'); break;
                case '\\': resultado.push_back('\\'); break;
                case '/': resultado.push_back('/'); break;
                case 'b': resultado.push_back('\b'); break;
                case 'f': resultado.push_back('\f'); break;
                case 'n': resultado.push_back('\n'); break;
                case 'r': resultado.push_back('\r'); break;
                case 't': resultado.push_back('\t'); break;
                case 'u': {
                    std::uint32_t ponto = lerHexadecimal();
                    if (ponto >= 0xd800 && ponto <= 0xdbff) {
                        if (texto_.size() - posicao_ < 6 ||
                            texto_[posicao_] != '\\' ||
                            texto_[posicao_ + 1] != 'u') {
                            throw std::invalid_argument("par substituto unicode invalido");
                        }
                        posicao_ += 2;
                        const std::uint32_t baixo = lerHexadecimal();
                        if (baixo < 0xdc00 || baixo > 0xdfff) {
                            throw std::invalid_argument("par substituto unicode invalido");
                        }
                        ponto = 0x10000 + ((ponto - 0xd800) << 10) +
                                (baixo - 0xdc00);
                    } else if (ponto >= 0xdc00 && ponto <= 0xdfff) {
                        throw std::invalid_argument("par substituto unicode invalido");
                    }
                    anexarUtf8(resultado, ponto);
                    break;
                }
                default:
                    throw std::invalid_argument("escape JSON invalido");
            }
        }
        throw std::invalid_argument("string JSON nao terminada");
    }

    static bool numeroJsonValido(const std::string& valor) {
        std::size_t indice = 0;
        if (indice < valor.size() && valor[indice] == '-') ++indice;
        if (indice == valor.size()) return false;
        if (valor[indice] == '0') {
            ++indice;
            if (indice < valor.size() &&
                std::isdigit(static_cast<unsigned char>(valor[indice]))) {
                return false;
            }
        } else if (valor[indice] >= '1' && valor[indice] <= '9') {
            while (indice < valor.size() &&
                   std::isdigit(static_cast<unsigned char>(valor[indice]))) {
                ++indice;
            }
        } else {
            return false;
        }
        if (indice < valor.size() && valor[indice] == '.') {
            ++indice;
            const std::size_t inicioFracao = indice;
            while (indice < valor.size() &&
                   std::isdigit(static_cast<unsigned char>(valor[indice]))) {
                ++indice;
            }
            if (indice == inicioFracao) return false;
        }
        if (indice < valor.size() &&
            (valor[indice] == 'e' || valor[indice] == 'E')) {
            ++indice;
            if (indice < valor.size() &&
                (valor[indice] == '+' || valor[indice] == '-')) {
                ++indice;
            }
            const std::size_t inicioExpoente = indice;
            while (indice < valor.size() &&
                   std::isdigit(static_cast<unsigned char>(valor[indice]))) {
                ++indice;
            }
            if (indice == inicioExpoente) return false;
        }
        return indice == valor.size();
    }

    ValorJson lerValorSimples() {
        if (posicao_ < texto_.size() && texto_[posicao_] == '"') {
            return {lerString(), true, false};
        }
        const std::size_t inicio = posicao_;
        while (posicao_ < texto_.size() && texto_[posicao_] != ',' &&
               texto_[posicao_] != '}' &&
               !std::isspace(static_cast<unsigned char>(texto_[posicao_]))) {
            if (texto_[posicao_] == '{' || texto_[posicao_] == '[' ||
                texto_[posicao_] == ']') {
                throw std::invalid_argument("somente objetos JSON planos sao aceitos");
            }
            ++posicao_;
        }
        if (inicio == posicao_) {
            throw std::invalid_argument("valor JSON ausente");
        }
        const std::string valor = texto_.substr(inicio, posicao_ - inicio);
        if (valor == "null") return {valor, false, true};
        if (valor == "true" || valor == "false" || numeroJsonValido(valor)) {
            return {valor, false, false};
        }
        throw std::invalid_argument("valor JSON simples invalido");
    }

    void validarFim() {
        pularEspacos();
        if (posicao_ != texto_.size()) {
            throw std::invalid_argument("conteudo extra apos objeto JSON");
        }
    }
};

std::string campoObrigatorio(
    const ObjetoJson& campos,
    const std::string& chave) {
    const auto campo = campos.find(chave);
    if (campo == campos.end() || campo->second.nulo) {
        throw std::invalid_argument("campo obrigatorio ausente: " + chave);
    }
    if (!campo->second.texto) {
        throw std::invalid_argument("campo deve ser texto: " + chave);
    }
    return campo->second.valor;
}

int campoInteiro(const ObjetoJson& campos, const std::string& chave) {
    const auto campo = campos.find(chave);
    if (campo == campos.end() || campo->second.nulo || campo->second.texto) {
        throw std::invalid_argument("campo inteiro obrigatorio: " + chave);
    }
    const std::string& valor = campo->second.valor;
    int resultado = 0;
    const auto conversao =
        std::from_chars(valor.data(), valor.data() + valor.size(), resultado);
    if (conversao.ec != std::errc{} ||
        conversao.ptr != valor.data() + valor.size()) {
        throw std::invalid_argument("campo deve ser inteiro: " + chave);
    }
    return resultado;
}

std::string escaparJson(const std::string& valor) {
    std::string resultado = "\"";
    for (const unsigned char caractere : valor) {
        switch (caractere) {
            case '"': resultado += "\\\""; break;
            case '\\': resultado += "\\\\"; break;
            case '\b': resultado += "\\b"; break;
            case '\f': resultado += "\\f"; break;
            case '\n': resultado += "\\n"; break;
            case '\r': resultado += "\\r"; break;
            case '\t': resultado += "\\t"; break;
            default:
                if (caractere < 0x20) {
                    constexpr char hex[] = "0123456789abcdef";
                    resultado += "\\u00";
                    resultado.push_back(hex[caractere >> 4]);
                    resultado.push_back(hex[caractere & 0x0f]);
                } else {
                    resultado.push_back(static_cast<char>(caractere));
                }
        }
    }
    resultado.push_back('"');
    return resultado;
}

std::string jsonProduto(const aed::ItemEstoque& item) {
    return "{\"id\":" + escaparJson(item.id) +
           ",\"produtoId\":" + escaparJson(item.produtoId) +
           ",\"nome\":" + escaparJson(item.nome) +
           ",\"quantidade\":" + std::to_string(item.quantidade) +
           ",\"prioridadeSaida\":" + std::to_string(item.prioridadeSaida) +
           ",\"validade\":" + escaparJson(item.validade) + "}";
}

std::string nomeStatus(aed::StatusProcessamentoPedido status) {
    switch (status) {
        case aed::StatusProcessamentoPedido::PROCESSADO: return "PROCESSADO";
        case aed::StatusProcessamentoPedido::FILA_VAZIA: return "FILA_VAZIA";
        case aed::StatusProcessamentoPedido::PRODUTO_INEXISTENTE:
            return "PRODUTO_INEXISTENTE";
        case aed::StatusProcessamentoPedido::ESTOQUE_INSUFICIENTE:
            return "ESTOQUE_INSUFICIENTE";
    }
    return "STATUS_DESCONHECIDO";
}

std::string executarComando(
    aed::GerenciadorEstoque& estoque,
    const ObjetoJson& campos) {
    const std::string comando = campoObrigatorio(campos, "comando");

    if (comando == "inserir") {
        const auto validade = campos.find("validade");
        if (validade != campos.end() && !validade->second.nulo &&
            !validade->second.texto) {
            throw std::invalid_argument("validade deve ser texto ou null");
        }
        estoque.cadastrarProduto({
            campoObrigatorio(campos, "id"),
            campoObrigatorio(campos, "produtoId"),
            campoObrigatorio(campos, "nome"),
            campoInteiro(campos, "quantidade"),
            campoInteiro(campos, "prioridadeSaida"),
            validade == campos.end() || validade->second.nulo
                ? ""
                : validade->second.valor,
        });
        return "{\"ok\":true,\"comando\":\"inserir\"}";
    }

    if (comando == "consultar") {
        const auto item = estoque.consultarPorCodigo(
            campoObrigatorio(campos, "produtoId"));
        return item ? "{\"ok\":true,\"produto\":" + jsonProduto(*item) + "}"
                    : "{\"ok\":false,\"erro\":\"PRODUTO_NAO_ENCONTRADO\"}";
    }

    if (comando == "buscar_nome_abb" || comando == "buscar_nome_binaria") {
        const std::string nome = campoObrigatorio(campos, "nome");
        const auto item = comando == "buscar_nome_abb"
                              ? estoque.buscarPorNomeABB(nome)
                              : estoque.buscarPorNomeBinaria(nome);
        return item ? "{\"ok\":true,\"produto\":" + jsonProduto(*item) + "}"
                    : "{\"ok\":false,\"erro\":\"PRODUTO_NAO_ENCONTRADO\"}";
    }

    if (comando == "remover") {
        const bool removido =
            estoque.removerProduto(campoObrigatorio(campos, "produtoId"));
        return removido ? "{\"ok\":true,\"removido\":true}"
                        : "{\"ok\":false,\"erro\":\"PRODUTO_NAO_ENCONTRADO\"}";
    }

    if (comando == "solicitar_pedido") {
        estoque.solicitarPedido({
            campoObrigatorio(campos, "pedidoId"),
            campoObrigatorio(campos, "produtoId"),
            campoInteiro(campos, "quantidade"),
        });
        return "{\"ok\":true,\"comando\":\"solicitar_pedido\"}";
    }

    if (comando == "processar_pedido") {
        const auto resultado = estoque.processarProximoPedidoComStatus();
        std::string resposta =
            "{\"ok\":" +
            std::string(resultado.status ==
                                aed::StatusProcessamentoPedido::PROCESSADO
                            ? "true"
                            : "false") +
            ",\"status\":" + escaparJson(nomeStatus(resultado.status));
        if (resultado.pedido) {
            resposta += ",\"pedidoId\":" + escaparJson(resultado.pedido->id);
        }
        resposta += "}";
        return resposta;
    }

    if (comando == "desfazer") {
        const bool desfeito = estoque.desfazerUltimaOperacao();
        return std::string("{\"ok\":") + (desfeito ? "true" : "false") +
               ",\"desfeito\":" + (desfeito ? "true" : "false") + "}";
    }

    if (comando == "listar") {
        std::string resposta = "{\"ok\":true,\"produtos\":[";
        const auto produtos = estoque.listarEstoque();
        for (std::size_t i = 0; i < produtos.size(); ++i) {
            if (i > 0) resposta += ',';
            resposta += jsonProduto(produtos[i]);
        }
        resposta += "]}";
        return resposta;
    }

    if (comando == "listar_pedidos") {
        std::string resposta = "{\"ok\":true,\"pedidos\":[";
        const auto pedidos = estoque.listarFilaPedidos();
        for (std::size_t i = 0; i < pedidos.size(); ++i) {
            if (i > 0) resposta += ',';
            resposta += "{\"pedidoId\":" + escaparJson(pedidos[i].id) +
                        ",\"produtoId\":" +
                        escaparJson(pedidos[i].produtoId) +
                        ",\"quantidade\":" +
                        std::to_string(pedidos[i].quantidade) + "}";
        }
        resposta += "]}";
        return resposta;
    }

    throw std::invalid_argument("comando desconhecido: " + comando);
}

}  // namespace

int main() {
    aed::GerenciadorEstoque estoque;
    std::string linha;
    while (std::getline(std::cin, linha)) {
        if (linha.find_first_not_of(" \t\r\n") == std::string::npos) {
            continue;
        }
        try {
            const auto campos = LeitorJsonObjeto(linha).ler();
            std::cout << executarComando(estoque, campos) << '\n';
        } catch (const std::exception& erro) {
            std::cout << "{\"ok\":false,\"erro\":"
                      << escaparJson(erro.what()) << "}\n";
        }
    }
    return 0;
}
