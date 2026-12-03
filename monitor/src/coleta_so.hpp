#ifndef MONITOR_COLETA_SO_HPP
#define MONITOR_COLETA_SO_HPP

#include <dirent.h>
#include <sys/statvfs.h>

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

namespace monitor {

struct CpuTick {
    std::string nome;
    unsigned long long total = 0;
    unsigned long long ocioso = 0;
};

struct CpuNucleo {
    std::string nome;
    double usoPercentual = 0.0;
};

struct ProcessoInfo {
    int pid = 0;
    std::string nome;
    std::string estado;
    long long rssKb = 0;
    int threads = 1;
};

struct SnapshotHardware {
    std::string coletadoEm;
    double cpuTotalPercentual = 0.0;
    std::vector<CpuNucleo> cpuPorNucleo;
    long long memoriaTotalKb = 0;
    long long memoriaDisponivelKb = 0;
    long long memoriaUsadaKb = 0;
    double memoriaUsoPercentual = 0.0;
    long long swapTotalKb = 0;
    long long swapLivreKb = 0;
    long long discoTotalBytes = 0;
    long long discoUsadoBytes = 0;
    long long discoLivreBytes = 0;
    double discoUsoPercentual = 0.0;
    double load1m = 0.0;
    double load5m = 0.0;
    double load15m = 0.0;
    double uptimeSegundos = 0.0;
    int totalProcessos = 0;
    int totalThreads = 0;
    std::vector<ProcessoInfo> processos;
};

inline std::vector<CpuTick> lerProcStat(const std::string& procRoot) {
    std::vector<CpuTick> ticks;
    std::ifstream arq(procRoot + "/stat");
    std::string linha;
    while (std::getline(arq, linha)) {
        if (linha.rfind("cpu", 0) != 0) {
            break;
        }
        std::istringstream iss(linha);
        CpuTick t{};
        unsigned long long user = 0, nice = 0, system = 0, idle = 0, iowait = 0,
                           irq = 0, softirq = 0, steal = 0;
        iss >> t.nome >> user >> nice >> system >> idle >> iowait >> irq >> softirq >> steal;
        t.ocioso = idle + iowait;
        t.total = user + nice + system + idle + iowait + irq + softirq + steal;
        ticks.push_back(t);
    }
    return ticks;
}

inline void lerProcMeminfo(const std::string& procRoot, SnapshotHardware& snap) {
    std::ifstream arq(procRoot + "/meminfo");
    std::string linha;
    long long memFree = 0;
    bool temAvailable = false;
    while (std::getline(arq, linha)) {
        std::istringstream iss(linha);
        std::string chave;
        long long valor = 0;
        iss >> chave >> valor;
        if (chave == "MemTotal:") snap.memoriaTotalKb = valor;
        else if (chave == "MemAvailable:") { snap.memoriaDisponivelKb = valor; temAvailable = true; }
        else if (chave == "MemFree:") memFree = valor;
        else if (chave == "SwapTotal:") snap.swapTotalKb = valor;
        else if (chave == "SwapFree:") snap.swapLivreKb = valor;
    }
    if (!temAvailable) {
        snap.memoriaDisponivelKb = memFree;
    }
    snap.memoriaUsadaKb = std::max(0LL, snap.memoriaTotalKb - snap.memoriaDisponivelKb);
    if (snap.memoriaTotalKb > 0) {
        snap.memoriaUsoPercentual =
            (static_cast<double>(snap.memoriaUsadaKb) / static_cast<double>(snap.memoriaTotalKb)) * 100.0;
    }
}

inline void lerProcLoadEUptime(const std::string& procRoot, SnapshotHardware& snap) {
    {
        std::ifstream arq(procRoot + "/loadavg");
        arq >> snap.load1m >> snap.load5m >> snap.load15m;
    }
    {
        std::ifstream arq(procRoot + "/uptime");
        arq >> snap.uptimeSegundos;
    }
}

inline void lerDisco(const std::string& caminhoDisco, SnapshotHardware& snap) {
    struct statvfs st{};
    if (statvfs(caminhoDisco.c_str(), &st) == 0) {
        const long long total = static_cast<long long>(st.f_blocks) * static_cast<long long>(st.f_frsize);
        const long long livre = static_cast<long long>(st.f_bavail) * static_cast<long long>(st.f_frsize);
        const long long usado = std::max(0LL, total - static_cast<long long>(st.f_bfree) * static_cast<long long>(st.f_frsize));
        snap.discoTotalBytes = total;
        snap.discoLivreBytes = livre;
        snap.discoUsadoBytes = usado;
        if (total > 0) {
            snap.discoUsoPercentual = (static_cast<double>(usado) / static_cast<double>(total)) * 100.0;
        }
    }
}

inline bool ehNumeroPositivo(const char* s) {
    if (!s || !*s) return false;
    for (const char* p = s; *p; ++p) {
        if (!std::isdigit(static_cast<unsigned char>(*p))) return false;
    }
    return true;
}

inline void lerProcessos(const std::string& procRoot, SnapshotHardware& snap) {
    DIR* dir = opendir(procRoot.c_str());
    if (!dir) return;

    snap.processos.clear();
    snap.totalProcessos = 0;
    snap.totalThreads = 0;

    struct dirent* entrada = nullptr;
    while ((entrada = readdir(dir)) != nullptr) {
        if (!ehNumeroPositivo(entrada->d_name)) continue;
        const int pid = std::atoi(entrada->d_name);
        std::ifstream statusArq(procRoot + "/" + entrada->d_name + "/status");
        if (!statusArq.is_open()) continue;

        ProcessoInfo info{};
        info.pid = pid;
        info.estado = "?";
        info.threads = 1;

        std::string linha;
        while (std::getline(statusArq, linha)) {
            if (linha.rfind("Name:", 0) == 0) {
                std::istringstream iss(linha.substr(5));
                iss >> info.nome;
            } else if (linha.rfind("State:", 0) == 0) {
                std::istringstream iss(linha.substr(6));
                iss >> info.estado;
            } else if (linha.rfind("Threads:", 0) == 0) {
                std::istringstream iss(linha.substr(8));
                iss >> info.threads;
            } else if (linha.rfind("VmRSS:", 0) == 0) {
                std::istringstream iss(linha.substr(6));
                iss >> info.rssKb;
            }
        }

        if (!info.nome.empty()) {
            ++snap.totalProcessos;
            snap.totalThreads += std::max(1, info.threads);
            snap.processos.push_back(info);
        }
    }
    closedir(dir);
}

inline SnapshotHardware coletarHardware(const std::string& procRoot,
                                        const std::string& caminhoDisco,
                                        const std::string& timestampIso,
                                        std::vector<CpuTick>& ticksAnteriores) {
    SnapshotHardware snap{};
    snap.coletadoEm = timestampIso;

    const auto ticksAtuais = lerProcStat(procRoot);
    if (!ticksAnteriores.empty() && ticksAtuais.size() == ticksAnteriores.size()) {
        for (size_t i = 0; i < ticksAtuais.size(); ++i) {
            const unsigned long long deltaTotal =
                ticksAtuais[i].total >= ticksAnteriores[i].total
                    ? ticksAtuais[i].total - ticksAnteriores[i].total
                    : 0;
            const unsigned long long deltaOcioso =
                ticksAtuais[i].ocioso >= ticksAnteriores[i].ocioso
                    ? ticksAtuais[i].ocioso - ticksAnteriores[i].ocioso
                    : 0;
            double uso = 0.0;
            if (deltaTotal > 0 && deltaTotal >= deltaOcioso) {
                uso = (static_cast<double>(deltaTotal - deltaOcioso) / static_cast<double>(deltaTotal)) * 100.0;
            }
            if (ticksAtuais[i].nome == "cpu") {
                snap.cpuTotalPercentual = uso;
            } else {
                snap.cpuPorNucleo.push_back(CpuNucleo{ticksAtuais[i].nome, uso});
            }
        }
    } else {
        for (size_t i = 0; i < ticksAtuais.size(); ++i) {
            if (ticksAtuais[i].nome != "cpu") {
                snap.cpuPorNucleo.push_back(CpuNucleo{ticksAtuais[i].nome, 0.0});
            }
        }
    }
    ticksAnteriores = ticksAtuais;

    lerProcMeminfo(procRoot, snap);
    lerProcLoadEUptime(procRoot, snap);
    lerDisco(caminhoDisco, snap);
    lerProcessos(procRoot, snap);
    return snap;
}

}  // namespace monitor

#endif  // MONITOR_COLETA_SO_HPP
