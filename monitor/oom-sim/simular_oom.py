#!/usr/bin/env python3
"""Demo controlada de OOMKilled (Bonus AV2).

Aloca blocos de 4 MB a cada segundo ate o limite de memoria do container (mem_limit)
acionar o OOM Killer do kernel Linux. O evento aparece imediatamente no Nivel 2
(Containers) e na Linha do Tempo de Eventos do painel.
"""

import os
import time


def main() -> None:
    passo_mb = int(os.environ.get("OOM_PASSO_MB", "4"))
    intervalo_s = float(os.environ.get("OOM_INTERVALO_S", "1.0"))
    blocos = []
    alocado_mb = 0
    print(
        f"[demo-oom] Iniciando alocacao progressiva (+{passo_mb} MB a cada {intervalo_s}s)...",
        flush=True,
    )
    while True:
        blocos.append(bytearray(passo_mb * 1024 * 1024))
        alocado_mb += passo_mb
        print(f"[demo-oom] Memoria alocada: {alocado_mb} MB", flush=True)
        time.sleep(intervalo_s)


if __name__ == "__main__":
    main()
