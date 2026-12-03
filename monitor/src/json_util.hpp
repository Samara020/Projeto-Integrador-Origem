#ifndef MONITOR_JSON_UTIL_HPP
#define MONITOR_JSON_UTIL_HPP

#include <cctype>
#include <cstdlib>
#include <iomanip>
#include <sstream>
#include <string>

namespace monitor {

inline std::string escaparJson(const std::string& texto) {
    std::ostringstream oss;
    for (unsigned char c : texto) {
        switch (c) {
            case '"':  oss << "\\\""; break;
            case '\\': oss << "\\\\"; break;
            case '\b': oss << "\\b"; break;
            case '\f': oss << "\\f"; break;
            case '\n': oss << "\\n"; break;
            case '\r': oss << "\\r"; break;
            case '\t': oss << "\\t"; break;
            default:
                if (c < 0x20) {
                    oss << "\\u" << std::hex << std::setw(4) << std::setfill('0')
                        << static_cast<int>(c) << std::dec;
                } else {
                    oss << static_cast<char>(c);
                }
        }
    }
    return oss.str();
}

inline std::string fmtDouble(double valor, int casas = 2) {
    std::ostringstream oss;
    oss << std::fixed << std::setprecision(casas) << valor;
    return oss.str();
}

// Extrai um trecho de objeto JSON aninhado a partir de uma chave: "chave":{...}
inline std::string extrairObjetoJson(const std::string& json, const std::string& chave, size_t inicio = 0) {
    const std::string padrao = "\"" + chave + "\"";
    size_t pos = json.find(padrao, inicio);
    if (pos == std::string::npos) return "";
    pos = json.find('{', pos + padrao.size());
    if (pos == std::string::npos) return "";
    int profundidade = 0;
    bool emString = false;
    bool escapado = false;
    for (size_t i = pos; i < json.size(); ++i) {
        char c = json[i];
        if (escapado) {
            escapado = false;
            continue;
        }
        if (c == '\\' && emString) {
            escapado = true;
            continue;
        }
        if (c == '"') {
            emString = !emString;
            continue;
        }
        if (!emString) {
            if (c == '{') ++profundidade;
            else if (c == '}') {
                --profundidade;
                if (profundidade == 0) {
                    return json.substr(pos, i - pos + 1);
                }
            }
        }
    }
    return "";
}

inline std::string extrairStringJson(const std::string& json, const std::string& chave, size_t inicio = 0) {
    const std::string padrao = "\"" + chave + "\"";
    size_t pos = json.find(padrao, inicio);
    if (pos == std::string::npos) return "";
    pos = json.find(':', pos + padrao.size());
    if (pos == std::string::npos) return "";
    ++pos;
    while (pos < json.size() && std::isspace(static_cast<unsigned char>(json[pos]))) ++pos;
    if (pos >= json.size() || json[pos] != '"') return "";
    ++pos;
    std::string resultado;
    bool escapado = false;
    while (pos < json.size()) {
        char c = json[pos++];
        if (escapado) {
            resultado.push_back(c);
            escapado = false;
        } else if (c == '\\') {
            escapado = true;
        } else if (c == '"') {
            break;
        } else {
            resultado.push_back(c);
        }
    }
    return resultado;
}

inline long long extrairInteiroJson(const std::string& json, const std::string& chave, long long padraoVal = 0, size_t inicio = 0) {
    const std::string padrao = "\"" + chave + "\"";
    size_t pos = json.find(padrao, inicio);
    if (pos == std::string::npos) return padraoVal;
    pos = json.find(':', pos + padrao.size());
    if (pos == std::string::npos) return padraoVal;
    ++pos;
    while (pos < json.size() && std::isspace(static_cast<unsigned char>(json[pos]))) ++pos;
    if (pos >= json.size()) return padraoVal;
    char* fim = nullptr;
    long long v = std::strtoll(json.c_str() + pos, &fim, 10);
    if (fim == json.c_str() + pos) return padraoVal;
    return v;
}

inline bool extrairBoolJson(const std::string& json, const std::string& chave, bool padraoVal = false, size_t inicio = 0) {
    const std::string padrao = "\"" + chave + "\"";
    size_t pos = json.find(padrao, inicio);
    if (pos == std::string::npos) return padraoVal;
    pos = json.find(':', pos + padrao.size());
    if (pos == std::string::npos) return padraoVal;
    ++pos;
    while (pos < json.size() && std::isspace(static_cast<unsigned char>(json[pos]))) ++pos;
    if (json.compare(pos, 4, "true") == 0) return true;
    if (json.compare(pos, 5, "false") == 0) return false;
    return padraoVal;
}

inline std::string paraMinusculo(std::string s) {
    for (char& c : s) {
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    return s;
}

}  // namespace monitor

#endif  // MONITOR_JSON_UTIL_HPP
