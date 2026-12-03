#!/usr/bin/env python3
"""Gera carga concorrente com threads para testes do monitor.sh (Amazon Linux 2023 / Linux).

Uso:
    python3 scripts/carga_threads.py --threads 4 --duracao 60
"""

import argparse
import threading
import time


def trabalho(duracao: float) -> None:
    fim = time.time() + duracao
    acumulador = 0
    while time.time() < fim:
        acumulador += sum(i * i for i in range(10000))
    _ = acumulador


def main() -> None:
    parser = argparse.ArgumentParser(description="Carga CPU multi-thread para testes de monitoramento")
    parser.add_argument("--threads", type=int, default=4, help="Numero de threads trabalhadoras (padrao: 4)")
    parser.add_argument("--duracao", type=float, default=60.0, help="Duracao em segundos (padrao: 60)")
    args = parser.parse_args()

    print(f"Iniciando carga com {args.threads} threads por {args.duracao:.0f}s...", flush=True)
    workers = [threading.Thread(target=trabalho, args=(args.duracao,)) for _ in range(args.threads)]
    for w in workers:
        w.start()
    for w in workers:
        w.join()
    print("Carga finalizada.", flush=True)


if __name__ == "__main__":
    main()
