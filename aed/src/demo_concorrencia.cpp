#include <atomic>
#include <cassert>
#include <chrono>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "FilaCircular.hpp"

using namespace aed;

// Etapa 2: Base de concorrencia
// 1) Demonstra race condition real em contador compartilhado sem sincronizacao.
// 2) Corrige com std::mutex e demonstra produtor-consumidor sincronizado
//    usando a FilaCircular propria + std::mutex + std::condition_variable.

struct EventoMetricas {
    int produtorId;
    int sequencia;
};

static long long demonstrarRaceConditionSemLock(int threads, int incrementosPorThread) {
    volatile long long contadorInseguro = 0;
    std::vector<std::thread> workers;
    workers.reserve(static_cast<size_t>(threads));

    for (int t = 0; t < threads; ++t) {
        workers.emplace_back([&contadorInseguro, incrementosPorThread]() {
            for (int i = 0; i < incrementosPorThread; ++i) {
                long long valor = contadorInseguro;
                contadorInseguro = valor + 1;
            }
        });
    }
    for (auto& w : workers) {
        w.join();
    }
    return contadorInseguro;
}

static long long demonstrarContadorComMutex(int threads, int incrementosPorThread) {
    long long contadorSeguro = 0;
    std::mutex trava;
    std::vector<std::thread> workers;
    workers.reserve(static_cast<size_t>(threads));

    for (int t = 0; t < threads; ++t) {
        workers.emplace_back([&contadorSeguro, &trava, incrementosPorThread]() {
            for (int i = 0; i < incrementosPorThread; ++i) {
                std::lock_guard<std::mutex> guarda(trava);
                ++contadorSeguro;
            }
        });
    }
    for (auto& w : workers) {
        w.join();
    }
    return contadorSeguro;
}

static bool executarProdutorConsumidor(int numProdutores, int numConsumidores,
                                       int itensPorProdutor, size_t capacidadeBuffer) {
    FilaCircular<EventoMetricas> buffer(capacidadeBuffer);
    std::mutex mtx;
    std::condition_variable cvNaoCheio;
    std::condition_variable cvNaoVazio;
    int produtoresAtivos = numProdutores;

    long long totalConsumido = 0;
    long long somaEsperada = 0;
    long long somaConsumida = 0;
    std::mutex mtxResultado;

    for (int p = 0; p < numProdutores; ++p) {
        for (int i = 1; i <= itensPorProdutor; ++i) {
            somaEsperada += (p * 100000LL) + i;
        }
    }

    std::vector<std::thread> produtores;
    std::vector<std::thread> consumidores;

    for (int p = 0; p < numProdutores; ++p) {
        produtores.emplace_back([&, p]() {
            for (int i = 1; i <= itensPorProdutor; ++i) {
                std::unique_lock<std::mutex> lock(mtx);
                cvNaoCheio.wait(lock, [&]() { return !buffer.estaCheia(); });
                buffer.enfileirar(EventoMetricas{p, i});
                lock.unlock();
                cvNaoVazio.notify_one();
            }
            {
                std::lock_guard<std::mutex> lock(mtx);
                --produtoresAtivos;
            }
            cvNaoVazio.notify_all();
        });
    }

    for (int c = 0; c < numConsumidores; ++c) {
        consumidores.emplace_back([&]() {
            long long localCount = 0;
            long long localSum = 0;
            while (true) {
                EventoMetricas evento{};
                {
                    std::unique_lock<std::mutex> lock(mtx);
                    cvNaoVazio.wait(lock, [&]() {
                        return !buffer.estaVazia() || produtoresAtivos == 0;
                    });
                    if (buffer.estaVazia() && produtoresAtivos == 0) {
                        break;
                    }
                    evento = buffer.desenfileirar();
                }
                cvNaoCheio.notify_one();
                ++localCount;
                localSum += (evento.produtorId * 100000LL) + evento.sequencia;
            }
            std::lock_guard<std::mutex> lock(mtxResultado);
            totalConsumido += localCount;
            somaConsumida += localSum;
        });
    }

    for (auto& t : produtores) t.join();
    for (auto& t : consumidores) t.join();

    const long long totalEsperado = static_cast<long long>(numProdutores) * itensPorProdutor;
    std::cout << "[Produtor-Consumidor] Produtores=" << numProdutores
              << " Consumidores=" << numConsumidores
              << " Buffer=" << capacidadeBuffer
              << " | Esperado=" << totalEsperado
              << " Consumido=" << totalConsumido
              << " ChecksumOK=" << (somaConsumida == somaEsperada ? "SIM" : "NAO") << "\n";

    return totalConsumido == totalEsperado && somaConsumida == somaEsperada;
}

int main(int argc, char** argv) {
    bool modoCheck = false;
    for (int i = 1; i < argc; ++i) {
        if (std::string(argv[i]) == "--check") {
            modoCheck = true;
        }
    }

    const int threads = 4;
    const int incrementos = 100000;
    const long long esperado = static_cast<long long>(threads) * incrementos;

    std::cout << "=== Demonstracao de Concorrencia (Etapa 2) ===\n";
    const long long resultadoRace = demonstrarRaceConditionSemLock(threads, incrementos);
    std::cout << "[Sem sincronizacao] Esperado=" << esperado
              << " Obtido=" << resultadoRace
              << " Perdas=" << (esperado - resultadoRace) << "\n";

    const long long resultadoSeguro = demonstrarContadorComMutex(threads, incrementos);
    std::cout << "[Com std::mutex]    Esperado=" << esperado
              << " Obtido=" << resultadoSeguro
              << " Perdas=" << (esperado - resultadoSeguro) << "\n";

    const bool pcOk = executarProdutorConsumidor(3, 2, 5000, 64);

    assert(resultadoSeguro == esperado);
    assert(pcOk);
    if (!modoCheck && resultadoRace == esperado) {
        std::cout << "[Nota] Em ambientes com 1 vCPU a race condition pode nao ocorrer em toda execucao.\n";
    }
    std::cout << "[OK] Concorrencia validada com sucesso!\n";
    return 0;
}
