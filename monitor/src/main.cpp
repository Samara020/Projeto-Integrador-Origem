#include <netinet/in.h>
#include <signal.h>
#include <sys/socket.h>
#include <unistd.h>

#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <iostream>
#include <map>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#include "BuscaBinaria.hpp"
#include "BuscaSequencial.hpp"
#include "FilaCircular.hpp"
#include "Ordenacao.hpp"
#include "TabelaHash.hpp"

#include "coleta_docker_http.hpp"
#include "coleta_so.hpp"
#include "json_util.hpp"

using namespace aed;
using namespace monitor;

namespace {

std::atomic<bool> gExecutando{true};

void tratarSinal(int) {
    gExecutando.store(false);
}

std::string timestampAgoraIso() {
    const auto agora = std::chrono::system_clock::now();
    const std::time_t tt = std::chrono::system_clock::to_time_t(agora);
    std::tm utc{};
    gmtime_r(&tt, &utc);
    char buf[32];
    std::strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &utc);
    return std::string(buf);
}

std::string obterEnv(const char* nome, const std::string& padrao) {
    const char* v = std::getenv(nome);
    return (v && *v) ? std::string(v) : padrao;
}

enum class TipoColeta {
    HARDWARE,
    CONTAINERS,
    SERVICOS
};

struct PacoteColeta {
    TipoColeta tipo = TipoColeta::HARDWARE;
    SnapshotHardware hardware;
    bool dockerDisponivel = false;
    std::vector<ContainerInfo> containers;
    std::vector<ServicoInfo> servicos;
};

struct EventoTimeline {
    long long id = 0;
    std::string ocorridoEm;
    std::string nivel;       // hardware, container, servico, coletor
    std::string severidade;  // INFO, ALERTA, CRITICO
    std::string origem;
    std::string mensagem;
};

struct AmostraHistoricoHw {
    std::string coletadoEm;
    double cpuTotalPercentual = 0.0;
    double memoriaUsoPercentual = 0.0;
    double discoUsoPercentual = 0.0;
};

struct EstadoContainerPrevio {
    std::string status;
    int reinicios = 0;
    bool oomKilled = false;
    bool alertaMemoriaAtivo = false;
};

struct EstadoServicoPrevio {
    std::string status;
    std::chrono::steady_clock::time_point saudavelDesde;
    bool jaIniciado = false;
    long long verificacoes = 0;
    long long falhas = 0;
};

// Buffer produtor-consumidor sincronizado sobre a FilaCircular propria de AED
class BufferColetaSincronizado {
public:
    explicit BufferColetaSincronizado(size_t capacidade)
        : fila_(capacidade) {}

    void publicar(const PacoteColeta& pacote) {
        std::unique_lock<std::mutex> lock(mtx_);
        if (fila_.estaCheia()) {
            // Descarta o pacote mais antigo em pico de carga para nunca travar produtores
            fila_.sobrescrever(pacote);
            ++descartes_;
        } else {
            fila_.enfileirar(pacote);
        }
        ++totalPublicados_;
        lock.unlock();
        cv_.notify_one();
    }

    bool consumir(PacoteColeta& destino) {
        std::unique_lock<std::mutex> lock(mtx_);
        cv_.wait_for(lock, std::chrono::milliseconds(500), [&]() {
            return !fila_.estaVazia() || !gExecutando.load();
        });
        if (fila_.estaVazia()) {
            return false;
        }
        destino = fila_.desenfileirar();
        ++totalConsumidos_;
        return true;
    }

    void acordar() {
        cv_.notify_all();
    }

    void obterMetricas(size_t& ocupacao, size_t& capacidade,
                       long long& publicados, long long& consumidos, long long& descartes) {
        std::lock_guard<std::mutex> lock(mtx_);
        ocupacao = fila_.tamanho();
        capacidade = fila_.capacidade();
        publicados = totalPublicados_;
        consumidos = totalConsumidos_;
        descartes = descartes_;
    }

private:
    FilaCircular<PacoteColeta> fila_;
    std::mutex mtx_;
    std::condition_variable cv_;
    long long totalPublicados_ = 0;
    long long totalConsumidos_ = 0;
    long long descartes_ = 0;
};

struct EstadoMonitor {
    std::mutex mtx;
    SnapshotHardware hardware;
    FilaCircular<AmostraHistoricoHw> historicoHardware{60};
    bool dockerDisponivel = false;
    std::vector<ContainerInfo> containers;
    std::vector<ServicoInfo> servicos;
    FilaCircular<EventoTimeline> eventos{200};
    TabelaHash<std::string, EstadoContainerPrevio> containersPrevios{64};
    TabelaHash<std::string, EstadoServicoPrevio> servicosPrevios{32};
    bool alertaMemHostAtivo = false;
    long long proximoEventoId = 1;
    std::chrono::steady_clock::time_point iniciadoEm = std::chrono::steady_clock::now();

    void registrarEventoSemLock(const std::string& nivel,
                                const std::string& severidade,
                                const std::string& origem,
                                const std::string& mensagem) {
        EventoTimeline ev{};
        ev.id = proximoEventoId++;
        ev.ocorridoEm = timestampAgoraIso();
        ev.nivel = nivel;
        ev.severidade = severidade;
        ev.origem = origem;
        ev.mensagem = mensagem;
        eventos.sobrescrever(ev);
    }
};

template <typename T, typename Comparador>
EstatisticasOrdenacao ordenarPorAlgoritmo(std::vector<T>& vetor,
                                          const std::string& algoritmo,
                                          Comparador comp,
                                          std::string& algoritmoUsadoOut) {
    if (algoritmo == "insertion") {
        algoritmoUsadoOut = "insertion";
        return insertionSort(vetor, comp);
    }
    if (algoritmo == "selection") {
        algoritmoUsadoOut = "selection";
        return selectionSort(vetor, comp);
    }
    if (algoritmo == "quick") {
        algoritmoUsadoOut = "quick";
        return quickSort(vetor, comp);
    }
    algoritmoUsadoOut = "merge";
    return mergeSort(vetor, comp);
}

std::string decodificarUrl(const std::string& s) {
    std::string out;
    for (size_t i = 0; i < s.size(); ++i) {
        if (s[i] == '+') {
            out.push_back(' ');
        } else if (s[i] == '%' && i + 2 < s.size()) {
            const std::string hex = s.substr(i + 1, 2);
            out.push_back(static_cast<char>(std::strtol(hex.c_str(), nullptr, 16)));
            i += 2;
        } else {
            out.push_back(s[i]);
        }
    }
    return out;
}

std::map<std::string, std::string> parsearQuery(const std::string& query) {
    std::map<std::string, std::string> params;
    std::istringstream iss(query);
    std::string par;
    while (std::getline(iss, par, '&')) {
        size_t eq = par.find('=');
        if (eq == std::string::npos) continue;
        params[decodificarUrl(par.substr(0, eq))] = decodificarUrl(par.substr(eq + 1));
    }
    return params;
}

std::string serializarHardwareJson(EstadoMonitor& estado,
                                   const std::map<std::string, std::string>& params) {
    SnapshotHardware snap;
    std::vector<AmostraHistoricoHw> hist;
    {
        std::lock_guard<std::mutex> lock(estado.mtx);
        snap = estado.hardware;
        hist = estado.historicoHardware.paraVetor();
    }

    const std::string ordenarPor = params.count("ordenar") ? params.at("ordenar") : "rss";
    const std::string algoritmo = params.count("algoritmo") ? params.at("algoritmo") : "merge";
    const std::string busca = params.count("busca") ? paraMinusculo(params.at("busca")) : "";
    const std::string modoBusca = params.count("modoBusca") ? params.at("modoBusca") : "sequencial";

    std::vector<ProcessoInfo> lista = snap.processos;
    std::string algoritmoUsado = "merge";
    EstatisticasOrdenacao statsOrd{};

    if (ordenarPor == "threads") {
        statsOrd = ordenarPorAlgoritmo(lista, algoritmo, [](const ProcessoInfo& a, const ProcessoInfo& b) {
            if (a.threads != b.threads) return a.threads > b.threads;
            return a.rssKb > b.rssKb;
        }, algoritmoUsado);
    } else if (ordenarPor == "nome") {
        statsOrd = ordenarPorAlgoritmo(lista, algoritmo, [](const ProcessoInfo& a, const ProcessoInfo& b) {
            const std::string na = paraMinusculo(a.nome);
            const std::string nb = paraMinusculo(b.nome);
            if (na != nb) return na < nb;
            return a.pid < b.pid;
        }, algoritmoUsado);
    } else if (ordenarPor == "pid") {
        statsOrd = ordenarPorAlgoritmo(lista, algoritmo, [](const ProcessoInfo& a, const ProcessoInfo& b) {
            return a.pid < b.pid;
        }, algoritmoUsado);
    } else {
        statsOrd = ordenarPorAlgoritmo(lista, algoritmo, [](const ProcessoInfo& a, const ProcessoInfo& b) {
            if (a.rssKb != b.rssKb) return a.rssKb > b.rssKb;
            return a.threads > b.threads;
        }, algoritmoUsado);
    }

    int comparacoesBusca = 0;
    std::string modoBuscaUsado = "nenhum";
    std::vector<ProcessoInfo> filtrados;

    if (!busca.empty()) {
        if (modoBusca == "binaria") {
            modoBuscaUsado = "binaria";
            std::vector<ProcessoInfo> porNome = lista;
            mergeSort(porNome, [](const ProcessoInfo& a, const ProcessoInfo& b) {
                return paraMinusculo(a.nome) < paraMinusculo(b.nome);
            });
            const auto res = buscaBinaria(porNome, busca, [](const ProcessoInfo& p, const std::string& chave) {
                const std::string n = paraMinusculo(p.nome);
                if (n < chave) return -1;
                if (n > chave) return 1;
                return 0;
            });
            comparacoesBusca = res.comparacoes;
            if (res.encontrado) {
                // Coleta todos com mesmo nome exato ao redor do indice encontrado
                int idx = res.index;
                while (idx > 0 && paraMinusculo(porNome[static_cast<size_t>(idx - 1)].nome) == busca) --idx;
                while (idx < static_cast<int>(porNome.size()) &&
                       paraMinusculo(porNome[static_cast<size_t>(idx)].nome) == busca) {
                    filtrados.push_back(porNome[static_cast<size_t>(idx++)]);
                }
            }
        } else {
            modoBuscaUsado = "sequencial";
            // Busca sequencial (exata via BuscaSequencial + correspondencia por substring)
            const auto resExato = buscaSequencial(lista, busca, [](const ProcessoInfo& p, const std::string& chave) {
                const std::string n = paraMinusculo(p.nome);
                return n == chave ? 0 : (n < chave ? -1 : 1);
            });
            comparacoesBusca = resExato.comparacoes;
            for (const auto& p : lista) {
                if (paraMinusculo(p.nome).find(busca) != std::string::npos ||
                    std::to_string(p.pid) == busca) {
                    filtrados.push_back(p);
                }
            }
        }
    } else {
        filtrados = lista;
    }

    const size_t limiteProcessos = std::min<size_t>(filtrados.size(), 40);

    std::ostringstream oss;
    oss << "{";
    oss << "\"coletadoEm\":\"" << escaparJson(snap.coletadoEm) << "\",";
    oss << "\"cpuTotalPercentual\":" << fmtDouble(snap.cpuTotalPercentual) << ",";
    oss << "\"cpuPorNucleo\":[";
    for (size_t i = 0; i < snap.cpuPorNucleo.size(); ++i) {
        if (i > 0) oss << ",";
        oss << "{\"nome\":\"" << escaparJson(snap.cpuPorNucleo[i].nome)
            << "\",\"usoPercentual\":" << fmtDouble(snap.cpuPorNucleo[i].usoPercentual) << "}";
    }
    oss << "],";
    oss << "\"memoria\":{"
        << "\"totalKb\":" << snap.memoriaTotalKb << ","
        << "\"usadaKb\":" << snap.memoriaUsadaKb << ","
        << "\"disponivelKb\":" << snap.memoriaDisponivelKb << ","
        << "\"usoPercentual\":" << fmtDouble(snap.memoriaUsoPercentual) << ","
        << "\"swapTotalKb\":" << snap.swapTotalKb << ","
        << "\"swapLivreKb\":" << snap.swapLivreKb
        << "},";
    oss << "\"disco\":{"
        << "\"totalBytes\":" << snap.discoTotalBytes << ","
        << "\"usadoBytes\":" << snap.discoUsadoBytes << ","
        << "\"livreBytes\":" << snap.discoLivreBytes << ","
        << "\"usoPercentual\":" << fmtDouble(snap.discoUsoPercentual)
        << "},";
    oss << "\"loadAverage\":{"
        << "\"m1\":" << fmtDouble(snap.load1m) << ","
        << "\"m5\":" << fmtDouble(snap.load5m) << ","
        << "\"m15\":" << fmtDouble(snap.load15m)
        << "},";
    oss << "\"uptimeSegundos\":" << fmtDouble(snap.uptimeSegundos, 0) << ",";
    oss << "\"totalProcessos\":" << snap.totalProcessos << ",";
    oss << "\"totalThreads\":" << snap.totalThreads << ",";
    oss << "\"aed\":{"
        << "\"algoritmoOrdenacao\":\"" << algoritmoUsado << "\","
        << "\"campoOrdenacao\":\"" << escaparJson(ordenarPor) << "\","
        << "\"comparacoesOrdenacao\":" << statsOrd.comparacoes << ","
        << "\"trocasOrdenacao\":" << statsOrd.trocas << ","
        << "\"modoBusca\":\"" << modoBuscaUsado << "\","
        << "\"comparacoesBusca\":" << comparacoesBusca
        << "},";
    oss << "\"historico\":[";
    for (size_t i = 0; i < hist.size(); ++i) {
        if (i > 0) oss << ",";
        oss << "{\"coletadoEm\":\"" << escaparJson(hist[i].coletadoEm)
            << "\",\"cpuTotalPercentual\":" << fmtDouble(hist[i].cpuTotalPercentual)
            << ",\"memoriaUsoPercentual\":" << fmtDouble(hist[i].memoriaUsoPercentual)
            << ",\"discoUsoPercentual\":" << fmtDouble(hist[i].discoUsoPercentual) << "}";
    }
    oss << "],";
    oss << "\"processos\":[";
    for (size_t i = 0; i < limiteProcessos; ++i) {
        if (i > 0) oss << ",";
        const auto& p = filtrados[i];
        oss << "{\"pid\":" << p.pid
            << ",\"nome\":\"" << escaparJson(p.nome)
            << "\",\"estado\":\"" << escaparJson(p.estado)
            << "\",\"rssKb\":" << p.rssKb
            << ",\"threads\":" << p.threads << "}";
    }
    oss << "]}";
    return oss.str();
}

std::string serializarContainersJson(EstadoMonitor& estado,
                                     const std::map<std::string, std::string>& params) {
    bool disponivel = false;
    std::vector<ContainerInfo> lista;
    {
        std::lock_guard<std::mutex> lock(estado.mtx);
        disponivel = estado.dockerDisponivel;
        lista = estado.containers;
    }

    const std::string ordenarPor = params.count("ordenar") ? params.at("ordenar") : "memoria";
    const std::string algoritmo = params.count("algoritmo") ? params.at("algoritmo") : "quick";
    const std::string busca = params.count("busca") ? paraMinusculo(params.at("busca")) : "";

    std::string algoritmoUsado = "quick";
    EstatisticasOrdenacao statsOrd{};
    if (ordenarPor == "cpu") {
        statsOrd = ordenarPorAlgoritmo(lista, algoritmo, [](const ContainerInfo& a, const ContainerInfo& b) {
            return a.cpuPercentual > b.cpuPercentual;
        }, algoritmoUsado);
    } else if (ordenarPor == "reinicios") {
        statsOrd = ordenarPorAlgoritmo(lista, algoritmo, [](const ContainerInfo& a, const ContainerInfo& b) {
            return a.reinicios > b.reinicios;
        }, algoritmoUsado);
    } else if (ordenarPor == "nome") {
        statsOrd = ordenarPorAlgoritmo(lista, algoritmo, [](const ContainerInfo& a, const ContainerInfo& b) {
            return paraMinusculo(a.nome) < paraMinusculo(b.nome);
        }, algoritmoUsado);
    } else {
        statsOrd = ordenarPorAlgoritmo(lista, algoritmo, [](const ContainerInfo& a, const ContainerInfo& b) {
            return a.memoriaUsoBytes > b.memoriaUsoBytes;
        }, algoritmoUsado);
    }

    std::vector<ContainerInfo> filtrados;
    for (const auto& c : lista) {
        if (busca.empty() ||
            paraMinusculo(c.nome).find(busca) != std::string::npos ||
            paraMinusculo(c.imagem).find(busca) != std::string::npos) {
            filtrados.push_back(c);
        }
    }

    int emExecucao = 0;
    int totalOom = 0;
    int totalReinicios = 0;
    for (const auto& c : lista) {
        if (c.status == "running") ++emExecucao;
        if (c.oomKilled) ++totalOom;
        totalReinicios += c.reinicios;
    }

    std::ostringstream oss;
    oss << "{";
    oss << "\"coletadoEm\":\"" << timestampAgoraIso() << "\",";
    oss << "\"dockerDisponivel\":" << (disponivel ? "true" : "false") << ",";
    oss << "\"resumo\":{"
        << "\"total\":" << lista.size() << ","
        << "\"emExecucao\":" << emExecucao << ","
        << "\"oomKilled\":" << totalOom << ","
        << "\"reiniciosTotais\":" << totalReinicios
        << "},";
    oss << "\"aed\":{"
        << "\"algoritmoOrdenacao\":\"" << algoritmoUsado << "\","
        << "\"comparacoesOrdenacao\":" << statsOrd.comparacoes << ","
        << "\"trocasOrdenacao\":" << statsOrd.trocas
        << "},";
    oss << "\"containers\":[";
    for (size_t i = 0; i < filtrados.size(); ++i) {
        if (i > 0) oss << ",";
        const auto& c = filtrados[i];
        oss << "{\"id\":\"" << escaparJson(c.id)
            << "\",\"nome\":\"" << escaparJson(c.nome)
            << "\",\"imagem\":\"" << escaparJson(c.imagem)
            << "\",\"status\":\"" << escaparJson(c.status)
            << "\",\"cpuPercentual\":" << fmtDouble(c.cpuPercentual)
            << ",\"memoriaUsoBytes\":" << c.memoriaUsoBytes
            << ",\"memoriaLimiteBytes\":" << c.memoriaLimiteBytes
            << ",\"memoriaPercentual\":" << fmtDouble(c.memoriaPercentual)
            << ",\"reinicios\":" << c.reinicios
            << ",\"oomKilled\":" << (c.oomKilled ? "true" : "false") << "}";
    }
    oss << "]}";
    return oss.str();
}

std::string serializarServicosJson(EstadoMonitor& estado) {
    std::vector<ServicoInfo> servs;
    {
        std::lock_guard<std::mutex> lock(estado.mtx);
        servs = estado.servicos;
    }

    std::ostringstream oss;
    oss << "{\"coletadoEm\":\"" << timestampAgoraIso() << "\",\"servicos\":[";
    for (size_t i = 0; i < servs.size(); ++i) {
        if (i > 0) oss << ",";
        const auto& s = servs[i];
        oss << "{\"nome\":\"" << escaparJson(s.nome)
            << "\",\"url\":\"" << escaparJson(s.url)
            << "\",\"status\":\"" << escaparJson(s.status)
            << "\",\"httpStatus\":" << s.httpStatus
            << ",\"tempoRespostaMs\":" << fmtDouble(s.tempoRespostaMs)
            << ",\"tempoNoArSegundos\":" << s.tempoNoArSegundos
            << ",\"verificacoes\":" << s.verificacoes
            << ",\"falhas\":" << s.falhas
            << ",\"ultimaVerificacao\":\"" << escaparJson(s.ultimaVerificacao) << "\"}";
    }
    oss << "]}";
    return oss.str();
}

std::string serializarEventosJson(EstadoMonitor& estado,
                                  const std::map<std::string, std::string>& params) {
    std::vector<EventoTimeline> lista;
    {
        std::lock_guard<std::mutex> lock(estado.mtx);
        lista = estado.eventos.paraVetor();
    }

    const std::string severidade = params.count("severidade") ? params.at("severidade") : "TODOS";
    const std::string busca = params.count("busca") ? paraMinusculo(params.at("busca")) : "";

    std::ostringstream oss;
    oss << "{\"coletadoEm\":\"" << timestampAgoraIso() << "\",\"eventos\":[";
    bool primeiro = true;
    for (auto it = lista.rbegin(); it != lista.rend(); ++it) {
        if (severidade != "TODOS" && it->severidade != severidade) continue;
        if (!busca.empty() &&
            paraMinusculo(it->mensagem).find(busca) == std::string::npos &&
            paraMinusculo(it->origem).find(busca) == std::string::npos) {
            continue;
        }
        if (!primeiro) oss << ",";
        primeiro = false;
        oss << "{\"id\":" << it->id
            << ",\"ocorridoEm\":\"" << escaparJson(it->ocorridoEm)
            << "\",\"nivel\":\"" << escaparJson(it->nivel)
            << "\",\"severidade\":\"" << escaparJson(it->severidade)
            << "\",\"origem\":\"" << escaparJson(it->origem)
            << "\",\"mensagem\":\"" << escaparJson(it->mensagem) << "\"}";
    }
    oss << "]}";
    return oss.str();
}

std::string serializarResumoJson(EstadoMonitor& estado, BufferColetaSincronizado& buffer) {
    size_t ocupacao = 0, capacidade = 0;
    long long publicados = 0, consumidos = 0, descartes = 0;
    buffer.obterMetricas(ocupacao, capacidade, publicados, consumidos, descartes);

    double cpu = 0.0, mem = 0.0, disco = 0.0;
    int processos = 0, threads = 0, containersTotal = 0, containersOom = 0, servicosOk = 0, servicosTotal = 0;
    size_t eventosTotal = 0;
    long long uptimeColetor = 0;
    {
        std::lock_guard<std::mutex> lock(estado.mtx);
        cpu = estado.hardware.cpuTotalPercentual;
        mem = estado.hardware.memoriaUsoPercentual;
        disco = estado.hardware.discoUsoPercentual;
        processos = estado.hardware.totalProcessos;
        threads = estado.hardware.totalThreads;
        containersTotal = static_cast<int>(estado.containers.size());
        for (const auto& c : estado.containers) {
            if (c.oomKilled) ++containersOom;
        }
        servicosTotal = static_cast<int>(estado.servicos.size());
        for (const auto& s : estado.servicos) {
            if (s.status == "operacional") ++servicosOk;
        }
        eventosTotal = estado.eventos.tamanho();
        uptimeColetor = std::chrono::duration_cast<std::chrono::seconds>(
            std::chrono::steady_clock::now() - estado.iniciadoEm).count();
    }

    std::ostringstream oss;
    oss << "{"
        << "\"status\":\"operacional\","
        << "\"coletadoEm\":\"" << timestampAgoraIso() << "\","
        << "\"uptimeColetorSegundos\":" << uptimeColetor << ","
        << "\"threadsColetor\":4,"
        << "\"bufferCircular\":{"
        << "\"ocupacao\":" << ocupacao << ","
        << "\"capacidade\":" << capacidade << ","
        << "\"publicados\":" << publicados << ","
        << "\"consumidos\":" << consumidos << ","
        << "\"descartes\":" << descartes
        << "},"
        << "\"hardware\":{\"cpuTotalPercentual\":" << fmtDouble(cpu)
        << ",\"memoriaUsoPercentual\":" << fmtDouble(mem)
        << ",\"discoUsoPercentual\":" << fmtDouble(disco)
        << ",\"totalProcessos\":" << processos
        << ",\"totalThreads\":" << threads << "},"
        << "\"containers\":{\"total\":" << containersTotal << ",\"oomKilled\":" << containersOom << "},"
        << "\"servicos\":{\"operacionais\":" << servicosOk << ",\"total\":" << servicosTotal << "},"
        << "\"eventosRegistrados\":" << eventosTotal
        << "}";
    return oss.str();
}

void responderHttp(int clientFd, int statusCode, const std::string& statusText, const std::string& corpo) {
    std::ostringstream oss;
    oss << "HTTP/1.1 " << statusCode << " " << statusText << "\r\n"
        << "Content-Type: application/json; charset=utf-8\r\n"
        << "Access-Control-Allow-Origin: *\r\n"
        << "Access-Control-Allow-Methods: GET, OPTIONS\r\n"
        << "Access-Control-Allow-Headers: Content-Type, Authorization\r\n"
        << "Content-Length: " << corpo.size() << "\r\n"
        << "Connection: close\r\n\r\n"
        << corpo;
    const std::string payload = oss.str();
    size_t enviado = 0;
    while (enviado < payload.size()) {
        ssize_t n = send(clientFd, payload.data() + enviado, payload.size() - enviado, 0);
        if (n <= 0) break;
        enviado += static_cast<size_t>(n);
    }
}

}  // namespace

int main() {
    signal(SIGPIPE, SIG_IGN);
    signal(SIGINT, tratarSinal);
    signal(SIGTERM, tratarSinal);

    const int porta = std::atoi(obterEnv("MONITOR_PORT", "4100").c_str());
    const std::string procRoot = obterEnv("HOST_PROC", "/proc");
    const std::string discoPath = obterEnv("HOST_DISK_PATH", "/");
    const std::string dockerSocket = obterEnv("DOCKER_SOCKET", "/var/run/docker.sock");
    const int intervaloHwMs = std::max(1000, std::atoi(obterEnv("MONITOR_INTERVALO_HW_MS", "2000").c_str()));
    const int intervaloDockerMs = std::max(2000, std::atoi(obterEnv("MONITOR_INTERVALO_DOCKER_MS", "5000").c_str()));
    const int intervaloServicosMs = std::max(2000, std::atoi(obterEnv("MONITOR_INTERVALO_SERVICOS_MS", "5000").c_str()));
    const double limiteAlertaMemPct = std::atof(obterEnv("MONITOR_MEM_ALERTA_PCT", "80").c_str());
    const std::string servicosEnv = obterEnv(
        "MONITOR_SERVICOS",
        "backend=http://backend:4000/health,modulo-ia=http://modulo-ia:3001/readyz,frontend=http://frontend:3000/,postgres=tcp://postgres:5432");
    const auto servicosAlvo = parsearServicosEnv(servicosEnv);

    BufferColetaSincronizado buffer(128);
    EstadoMonitor estado;
    {
        std::lock_guard<std::mutex> lock(estado.mtx);
        estado.registrarEventoSemLock("coletor", "INFO", "monitor-coletor",
                                      "Coletor concorrente iniciado com 4 threads e buffer FilaCircular(128).");
    }

    // Thread Produtor 1: Nivel 1 - Hardware / SO (/proc e statvfs)
    std::thread threadHardware([&]() {
        std::vector<CpuTick> ticksAnteriores;
        while (gExecutando.load()) {
            PacoteColeta pkt{};
            pkt.tipo = TipoColeta::HARDWARE;
            pkt.hardware = coletarHardware(procRoot, discoPath, timestampAgoraIso(), ticksAnteriores);
            buffer.publicar(pkt);
            std::this_thread::sleep_for(std::chrono::milliseconds(intervaloHwMs));
        }
    });

    // Thread Produtor 2: Nivel 2 - Containers (Docker Engine API via Unix socket)
    std::thread threadContainers([&]() {
        while (gExecutando.load()) {
            PacoteColeta pkt{};
            pkt.tipo = TipoColeta::CONTAINERS;
            pkt.dockerDisponivel = coletarContainersDocker(dockerSocket, pkt.containers);
            buffer.publicar(pkt);
            std::this_thread::sleep_for(std::chrono::milliseconds(intervaloDockerMs));
        }
    });

    // Thread Produtor 3: Nivel 3 - Servicos (health check HTTP/TCP)
    std::thread threadServicos([&]() {
        while (gExecutando.load()) {
            PacoteColeta pkt{};
            pkt.tipo = TipoColeta::SERVICOS;
            const std::string agoraIso = timestampAgoraIso();
            for (const auto& alvo : servicosAlvo) {
                bool ok = false;
                int httpStatus = 0;
                double latMs = 0.0;
                sondarServico(alvo, ok, httpStatus, latMs);
                ServicoInfo info{};
                info.nome = alvo.nome;
                info.url = alvo.urlOriginal;
                info.httpStatus = httpStatus;
                info.tempoRespostaMs = latMs;
                info.ultimaVerificacao = agoraIso;
                if (!ok) {
                    info.status = "indisponivel";
                } else if (latMs > 800.0) {
                    info.status = "degradado";
                } else {
                    info.status = "operacional";
                }
                pkt.servicos.push_back(info);
            }
            buffer.publicar(pkt);
            std::this_thread::sleep_for(std::chrono::milliseconds(intervaloServicosMs));
        }
    });

    // Thread Consumidor 4: processa buffer sincronizado e gera alertas/eventos
    std::thread threadConsumidor([&]() {
        while (gExecutando.load()) {
            PacoteColeta pkt{};
            if (!buffer.consumir(pkt)) {
                continue;
            }

            std::lock_guard<std::mutex> lock(estado.mtx);
            if (pkt.tipo == TipoColeta::HARDWARE) {
                estado.hardware = pkt.hardware;
                estado.historicoHardware.sobrescrever(AmostraHistoricoHw{
                    pkt.hardware.coletadoEm,
                    pkt.hardware.cpuTotalPercentual,
                    pkt.hardware.memoriaUsoPercentual,
                    pkt.hardware.discoUsoPercentual
                });

                if (pkt.hardware.memoriaUsoPercentual >= limiteAlertaMemPct && !estado.alertaMemHostAtivo) {
                    estado.alertaMemHostAtivo = true;
                    estado.registrarEventoSemLock(
                        "hardware", "ALERTA", "host-ram",
                        "Uso de memoria do host atingiu " + fmtDouble(pkt.hardware.memoriaUsoPercentual, 1) +
                            "% (limite " + fmtDouble(limiteAlertaMemPct, 0) + "%). Risco de OOM Killer.");
                } else if (pkt.hardware.memoriaUsoPercentual < limiteAlertaMemPct - 5.0 && estado.alertaMemHostAtivo) {
                    estado.alertaMemHostAtivo = false;
                    estado.registrarEventoSemLock(
                        "hardware", "INFO", "host-ram",
                        "Uso de memoria do host normalizado em " + fmtDouble(pkt.hardware.memoriaUsoPercentual, 1) + "%.");
                }
            } else if (pkt.tipo == TipoColeta::CONTAINERS) {
                estado.dockerDisponivel = pkt.dockerDisponivel;
                estado.containers = pkt.containers;
                for (const auto& c : pkt.containers) {
                    EstadoContainerPrevio prev{};
                    const bool existia = estado.containersPrevios.buscar(c.nome, prev);
                    const bool memAlta = c.memoriaLimiteBytes > 0 && c.memoriaPercentual >= limiteAlertaMemPct;

                    if (c.oomKilled && (!existia || !prev.oomKilled)) {
                        estado.registrarEventoSemLock(
                            "container", "CRITICO", c.nome,
                            "Container encerrado por OOMKilled (limite de memoria excedido).");
                    }
                    if (existia && c.reinicios > prev.reinicios) {
                        estado.registrarEventoSemLock(
                            "container", "ALERTA", c.nome,
                            "Container reiniciou (contagem de reinicios: " + std::to_string(c.reinicios) + ").");
                    }
                    if (existia && prev.status == "running" && c.status != "running") {
                        estado.registrarEventoSemLock(
                            "container", "CRITICO", c.nome,
                            "Container saiu do estado running para " + c.status + ".");
                    }
                    if (memAlta && (!existia || !prev.alertaMemoriaAtivo)) {
                        estado.registrarEventoSemLock(
                            "container", "ALERTA", c.nome,
                            "Memoria do container em " + fmtDouble(c.memoriaPercentual, 1) +
                                "% do limite (prevencao de OOM Killer).");
                    }

                    EstadoContainerPrevio novo{c.status, c.reinicios, c.oomKilled, memAlta};
                    estado.containersPrevios.inserir(c.nome, novo);
                }
            } else if (pkt.tipo == TipoColeta::SERVICOS) {
                const auto agoraSteady = std::chrono::steady_clock::now();
                std::vector<ServicoInfo> enriquecidos;
                for (auto s : pkt.servicos) {
                    EstadoServicoPrevio prev{};
                    const bool existia = estado.servicosPrevios.buscar(s.nome, prev);
                    if (!existia) {
                        prev.status = s.status;
                        prev.saudavelDesde = agoraSteady;
                        prev.jaIniciado = true;
                        prev.verificacoes = 0;
                        prev.falhas = 0;
                    }
                    ++prev.verificacoes;
                    if (s.status == "indisponivel") {
                        ++prev.falhas;
                        prev.saudavelDesde = agoraSteady;
                        if (existia && prev.status != "indisponivel") {
                            estado.registrarEventoSemLock(
                                "servico", "CRITICO", s.nome,
                                "Health check falhou (HTTP " + std::to_string(s.httpStatus) + ").");
                        }
                    } else {
                        if (existia && prev.status == "indisponivel") {
                            prev.saudavelDesde = agoraSteady;
                            estado.registrarEventoSemLock(
                                "servico", "INFO", s.nome,
                                "Servico recuperado (HTTP " + std::to_string(s.httpStatus) +
                                    ", " + fmtDouble(s.tempoRespostaMs, 1) + " ms).");
                        }
                        if (s.status == "degradado" && (!existia || prev.status != "degradado")) {
                            estado.registrarEventoSemLock(
                                "servico", "ALERTA", s.nome,
                                "Latencia elevada no servico: " + fmtDouble(s.tempoRespostaMs, 1) + " ms.");
                        }
                    }
                    s.verificacoes = prev.verificacoes;
                    s.falhas = prev.falhas;
                    s.tempoNoArSegundos =
                        (s.status == "indisponivel")
                            ? 0
                            : std::chrono::duration_cast<std::chrono::seconds>(
                                  agoraSteady - prev.saudavelDesde).count();
                    prev.status = s.status;
                    estado.servicosPrevios.inserir(s.nome, prev);
                    enriquecidos.push_back(s);
                }
                estado.servicos = enriquecidos;
            }
        }
    });

    // Servidor HTTP TCP na porta configurada
    int serverFd = socket(AF_INET, SOCK_STREAM, 0);
    if (serverFd < 0) {
        std::cerr << "[monitor-coletor] Falha ao criar socket HTTP\n";
        gExecutando.store(false);
    } else {
        int opt = 1;
        setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

        struct timeval tv{};
        tv.tv_sec = 1;
        tv.tv_usec = 0;
        setsockopt(serverFd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));

        struct sockaddr_in addr{};
        addr.sin_family = AF_INET;
        addr.sin_addr.s_addr = INADDR_ANY;
        addr.sin_port = htons(static_cast<uint16_t>(porta));

        if (bind(serverFd, reinterpret_cast<struct sockaddr*>(&addr), sizeof(addr)) < 0 ||
            listen(serverFd, 32) < 0) {
            std::cerr << "[monitor-coletor] Falha no bind/listen na porta " << porta << "\n";
            close(serverFd);
            gExecutando.store(false);
        } else {
            std::cout << "[monitor-coletor] Escutando em http://0.0.0.0:" << porta
                      << " (proc=" << procRoot << ", docker=" << dockerSocket << ")\n"
                      << std::flush;

            while (gExecutando.load()) {
                int clientFd = accept(serverFd, nullptr, nullptr);
                if (clientFd < 0) {
                    continue;
                }
                struct timeval ctv{};
                ctv.tv_sec = 2;
                ctv.tv_usec = 0;
                setsockopt(clientFd, SOL_SOCKET, SO_RCVTIMEO, &ctv, sizeof(ctv));

                char buf[4096];
                ssize_t n = recv(clientFd, buf, sizeof(buf) - 1, 0);
                if (n > 0) {
                    buf[n] = '\0';
                    std::istringstream iss(buf);
                    std::string metodo, alvo;
                    iss >> metodo >> alvo;

                    if (metodo == "OPTIONS") {
                        responderHttp(clientFd, 204, "No Content", "");
                    } else {
                        std::string rota = alvo;
                        std::map<std::string, std::string> params;
                        size_t q = alvo.find('?');
                        if (q != std::string::npos) {
                            rota = alvo.substr(0, q);
                            params = parsearQuery(alvo.substr(q + 1));
                        }

                        if (rota == "/health") {
                            responderHttp(clientFd, 200, "OK", "{\"status\":\"ok\",\"servico\":\"monitor-coletor\"}");
                        } else if (rota == "/api/monitor/resumo") {
                            responderHttp(clientFd, 200, "OK", serializarResumoJson(estado, buffer));
                        } else if (rota == "/api/monitor/hardware") {
                            responderHttp(clientFd, 200, "OK", serializarHardwareJson(estado, params));
                        } else if (rota == "/api/monitor/containers") {
                            responderHttp(clientFd, 200, "OK", serializarContainersJson(estado, params));
                        } else if (rota == "/api/monitor/servicos") {
                            responderHttp(clientFd, 200, "OK", serializarServicosJson(estado));
                        } else if (rota == "/api/monitor/eventos") {
                            responderHttp(clientFd, 200, "OK", serializarEventosJson(estado, params));
                        } else {
                            responderHttp(clientFd, 404, "Not Found", "{\"mensagem\":\"Rota nao encontrada\"}");
                        }
                    }
                }
                close(clientFd);
            }
            close(serverFd);
        }
    }

    buffer.acordar();
    if (threadHardware.joinable()) threadHardware.join();
    if (threadContainers.joinable()) threadContainers.join();
    if (threadServicos.joinable()) threadServicos.join();
    if (threadConsumidor.joinable()) threadConsumidor.join();
    return 0;
}
