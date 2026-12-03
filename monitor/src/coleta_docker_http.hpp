#ifndef MONITOR_COLETA_DOCKER_HTTP_HPP
#define MONITOR_COLETA_DOCKER_HTTP_HPP

#include <arpa/inet.h>
#include <netdb.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

#include <algorithm>
#include <chrono>
#include <cstring>
#include <sstream>
#include <string>
#include <vector>

#include "json_util.hpp"

namespace monitor {

struct ContainerInfo {
    std::string id;
    std::string nome;
    std::string imagem;
    std::string status;  // running, exited, restarting, paused, etc.
    double cpuPercentual = 0.0;
    long long memoriaUsoBytes = 0;
    long long memoriaLimiteBytes = 0;
    double memoriaPercentual = 0.0;
    int reinicios = 0;
    bool oomKilled = false;
};

struct ServicoAlvo {
    std::string nome;
    std::string protocolo;  // "http" ou "tcp"
    std::string host;
    int porta = 80;
    std::string caminho;
    std::string urlOriginal;
};

struct ServicoInfo {
    std::string nome;
    std::string url;
    std::string status;  // operacional, degradado, indisponivel
    int httpStatus = 0;
    double tempoRespostaMs = 0.0;
    long long tempoNoArSegundos = 0;
    long long verificacoes = 0;
    long long falhas = 0;
    std::string ultimaVerificacao;
};

inline std::string decodificarChunked(const std::string& corpo) {
    std::string saida;
    size_t pos = 0;
    while (pos < corpo.size()) {
        size_t fimLinha = corpo.find("\r\n", pos);
        if (fimLinha == std::string::npos) break;
        std::string tamHex = corpo.substr(pos, fimLinha - pos);
        size_t semi = tamHex.find(';');
        if (semi != std::string::npos) tamHex = tamHex.substr(0, semi);
        unsigned long tam = std::strtoul(tamHex.c_str(), nullptr, 16);
        if (tam == 0) break;
        pos = fimLinha + 2;
        if (pos + tam > corpo.size()) {
            saida.append(corpo, pos, corpo.size() - pos);
            break;
        }
        saida.append(corpo, pos, tam);
        pos += tam + 2;
    }
    return saida;
}

inline bool requisitarDockerUnix(const std::string& socketPath,
                                 const std::string& caminho,
                                 std::string& corpoOut) {
    int fd = socket(AF_UNIX, SOCK_STREAM, 0);
    if (fd < 0) return false;

    struct timeval tv{};
    tv.tv_sec = 3;
    tv.tv_usec = 0;
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    struct sockaddr_un addr{};
    addr.sun_family = AF_UNIX;
    if (socketPath.size() >= sizeof(addr.sun_path)) {
        close(fd);
        return false;
    }
    std::strncpy(addr.sun_path, socketPath.c_str(), sizeof(addr.sun_path) - 1);

    if (connect(fd, reinterpret_cast<struct sockaddr*>(&addr), sizeof(addr)) < 0) {
        close(fd);
        return false;
    }

    const std::string req = "GET " + caminho +
                            " HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n";
    if (send(fd, req.data(), req.size(), 0) < 0) {
        close(fd);
        return false;
    }

    std::string resposta;
    char buf[4096];
    ssize_t n = 0;
    while ((n = recv(fd, buf, sizeof(buf), 0)) > 0) {
        resposta.append(buf, static_cast<size_t>(n));
    }
    close(fd);

    size_t sep = resposta.find("\r\n\r\n");
    if (sep == std::string::npos) return false;

    const std::string cabecalho = resposta.substr(0, sep);
    std::string corpo = resposta.substr(sep + 4);
    if (paraMinusculo(cabecalho).find("transfer-encoding: chunked") != std::string::npos) {
        corpo = decodificarChunked(corpo);
    }
    corpoOut = corpo;
    return cabecalho.find(" 200 ") != std::string::npos;
}

inline std::vector<std::string> dividirArrayObjetosJson(const std::string& json) {
    std::vector<std::string> objetos;
    int profundidade = 0;
    bool emString = false;
    bool escapado = false;
    size_t inicioObj = std::string::npos;

    for (size_t i = 0; i < json.size(); ++i) {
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
        if (emString) continue;

        if (c == '{') {
            if (profundidade == 0) inicioObj = i;
            ++profundidade;
        } else if (c == '}') {
            --profundidade;
            if (profundidade == 0 && inicioObj != std::string::npos) {
                objetos.push_back(json.substr(inicioObj, i - inicioObj + 1));
                inicioObj = std::string::npos;
            }
        }
    }
    return objetos;
}

inline bool coletarContainersDocker(const std::string& socketPath,
                                    std::vector<ContainerInfo>& saida) {
    std::string listaJson;
    if (!requisitarDockerUnix(socketPath, "/containers/json?all=1", listaJson)) {
        return false;
    }

    saida.clear();
    const auto itens = dividirArrayObjetosJson(listaJson);
    for (const auto& item : itens) {
        ContainerInfo info{};
        const std::string idCompleto = extrairStringJson(item, "Id");
        if (idCompleto.empty()) continue;
        info.id = idCompleto.substr(0, std::min<size_t>(12, idCompleto.size()));
        info.imagem = extrairStringJson(item, "Image");
        info.status = extrairStringJson(item, "State");

        // Extrai primeiro nome de "Names":["/nome"]
        size_t posNames = item.find("\"Names\"");
        if (posNames != std::string::npos) {
            size_t abre = item.find('[', posNames);
            size_t aspas1 = item.find('"', abre);
            size_t aspas2 = (aspas1 != std::string::npos) ? item.find('"', aspas1 + 1) : std::string::npos;
            if (aspas1 != std::string::npos && aspas2 != std::string::npos) {
                info.nome = item.substr(aspas1 + 1, aspas2 - aspas1 - 1);
                if (!info.nome.empty() && info.nome[0] == '/') {
                    info.nome.erase(0, 1);
                }
            }
        }
        if (info.nome.empty()) info.nome = info.id;

        // Inspect para RestartCount, OOMKilled e Memory limit
        std::string inspectJson;
        if (requisitarDockerUnix(socketPath, "/containers/" + idCompleto + "/json", inspectJson)) {
            info.reinicios = static_cast<int>(extrairInteiroJson(inspectJson, "RestartCount", 0));
            const std::string stateObj = extrairObjetoJson(inspectJson, "State");
            if (!stateObj.empty()) {
                info.oomKilled = extrairBoolJson(stateObj, "OOMKilled", false);
                const std::string st = extrairStringJson(stateObj, "Status");
                if (!st.empty()) info.status = st;
            }
            const std::string hostCfg = extrairObjetoJson(inspectJson, "HostConfig");
            if (!hostCfg.empty()) {
                info.memoriaLimiteBytes = extrairInteiroJson(hostCfg, "Memory", 0);
            }
        }

        // Stats (apenas para containers em execucao)
        if (info.status == "running") {
            std::string statsJson;
            if (requisitarDockerUnix(socketPath, "/containers/" + idCompleto + "/stats?stream=false", statsJson)) {
                const std::string memObj = extrairObjetoJson(statsJson, "memory_stats");
                if (!memObj.empty()) {
                    const long long usage = extrairInteiroJson(memObj, "usage", 0);
                    const std::string innerStats = extrairObjetoJson(memObj, "stats");
                    const long long cache =
                        !innerStats.empty()
                            ? std::max(extrairInteiroJson(innerStats, "inactive_file", 0),
                                       extrairInteiroJson(innerStats, "cache", 0))
                            : 0;
                    info.memoriaUsoBytes = std::max(0LL, usage - cache);
                    const long long limiteStats = extrairInteiroJson(memObj, "limit", 0);
                    if (info.memoriaLimiteBytes <= 0 && limiteStats > 0) {
                        info.memoriaLimiteBytes = limiteStats;
                    }
                    if (info.memoriaLimiteBytes > 0) {
                        info.memoriaPercentual =
                            (static_cast<double>(info.memoriaUsoBytes) /
                             static_cast<double>(info.memoriaLimiteBytes)) * 100.0;
                    }
                }

                const std::string cpuObj = extrairObjetoJson(statsJson, "cpu_stats");
                const std::string preCpuObj = extrairObjetoJson(statsJson, "precpu_stats");
                if (!cpuObj.empty() && !preCpuObj.empty()) {
                    const long long totalCpu = extrairInteiroJson(cpuObj, "total_usage", 0);
                    const long long preTotalCpu = extrairInteiroJson(preCpuObj, "total_usage", 0);
                    const long long sysCpu = extrairInteiroJson(cpuObj, "system_cpu_usage", 0);
                    const long long preSysCpu = extrairInteiroJson(preCpuObj, "system_cpu_usage", 0);
                    const long long onlineCpus = std::max(1LL, extrairInteiroJson(cpuObj, "online_cpus", 1));
                    const long long cpuDelta = totalCpu - preTotalCpu;
                    const long long sysDelta = sysCpu - preSysCpu;
                    if (cpuDelta > 0 && sysDelta > 0) {
                        info.cpuPercentual =
                            (static_cast<double>(cpuDelta) / static_cast<double>(sysDelta)) *
                            static_cast<double>(onlineCpus) * 100.0;
                    }
                }
            }
        }

        saida.push_back(info);
    }
    return true;
}

inline std::vector<ServicoAlvo> parsearServicosEnv(const std::string& raw) {
    std::vector<ServicoAlvo> alvos;
    std::istringstream iss(raw);
    std::string item;
    while (std::getline(iss, item, ',')) {
        size_t eq = item.find('=');
        if (eq == std::string::npos) continue;
        ServicoAlvo alvo{};
        alvo.nome = item.substr(0, eq);
        alvo.urlOriginal = item.substr(eq + 1);
        std::string resto = alvo.urlOriginal;

        if (resto.rfind("http://", 0) == 0) {
            alvo.protocolo = "http";
            resto = resto.substr(7);
            alvo.porta = 80;
        } else if (resto.rfind("tcp://", 0) == 0) {
            alvo.protocolo = "tcp";
            resto = resto.substr(6);
            alvo.porta = 5432;
        } else {
            continue;
        }

        size_t barra = resto.find('/');
        std::string hostPorta = (barra == std::string::npos) ? resto : resto.substr(0, barra);
        alvo.caminho = (barra == std::string::npos) ? "/" : resto.substr(barra);

        size_t doisPontos = hostPorta.find(':');
        if (doisPontos != std::string::npos) {
            alvo.host = hostPorta.substr(0, doisPontos);
            alvo.porta = std::atoi(hostPorta.substr(doisPontos + 1).c_str());
        } else {
            alvo.host = hostPorta;
        }
        alvos.push_back(alvo);
    }
    return alvos;
}

inline void sondarServico(const ServicoAlvo& alvo, bool& saudavelOut, int& httpStatusOut, double& latenciaMsOut) {
    saudavelOut = false;
    httpStatusOut = 0;
    const auto inicio = std::chrono::steady_clock::now();

    struct addrinfo hints{}, *res = nullptr;
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    const std::string portaStr = std::to_string(alvo.porta);
    if (getaddrinfo(alvo.host.c_str(), portaStr.c_str(), &hints, &res) != 0 || !res) {
        const auto fim = std::chrono::steady_clock::now();
        latenciaMsOut = std::chrono::duration<double, std::milli>(fim - inicio).count();
        return;
    }

    int fd = socket(res->ai_family, res->ai_socktype, res->ai_protocol);
    if (fd < 0) {
        freeaddrinfo(res);
        const auto fim = std::chrono::steady_clock::now();
        latenciaMsOut = std::chrono::duration<double, std::milli>(fim - inicio).count();
        return;
    }

    struct timeval tv{};
    tv.tv_sec = 2;
    tv.tv_usec = 0;
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    if (connect(fd, res->ai_addr, res->ai_addrlen) == 0) {
        if (alvo.protocolo == "tcp") {
            saudavelOut = true;
            httpStatusOut = 200;
        } else {
            const std::string req = "GET " + alvo.caminho + " HTTP/1.1\r\nHost: " + alvo.host +
                                    "\r\nConnection: close\r\n\r\n";
            if (send(fd, req.data(), req.size(), 0) > 0) {
                char buf[512];
                ssize_t n = recv(fd, buf, sizeof(buf) - 1, 0);
                if (n > 0) {
                    buf[n] = '\0';
                    std::istringstream iss(buf);
                    std::string versao;
                    int codigo = 0;
                    iss >> versao >> codigo;
                    httpStatusOut = codigo;
                    saudavelOut = (codigo >= 200 && codigo < 400);
                }
            }
        }
    }

    close(fd);
    freeaddrinfo(res);
    const auto fim = std::chrono::steady_clock::now();
    latenciaMsOut = std::chrono::duration<double, std::milli>(fim - inicio).count();
}

}  // namespace monitor

#endif  // MONITOR_COLETA_DOCKER_HTTP_HPP
