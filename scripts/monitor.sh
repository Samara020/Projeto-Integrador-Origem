#!/usr/bin/env bash
# monitor.sh - Monitoramento de processo com CSV, alertas e extensoes de gerenciamento
# Compativel com Amazon Linux 2023, RHEL/Rocky/Alma, Ubuntu e containers Linux.
#
# Uso:
#   ./scripts/monitor.sh <PID|nome> [intervalo_s] [amostras] [limite_cpu] [max_rss_mb] [aplicar_renice]
#
# Exemplos:
#   ./scripts/monitor.sh $$ 1 5
#   ./scripts/monitor.sh node 1 60 100 512 sim
#   ./scripts/monitor.sh python3 1 30 150 0 nao

set -u
export LC_ALL=C # ponto decimal no CSV (evita "12,5" em sistemas pt_BR)

ALVO="${1:-}"
INTERVALO="${2:-1}"
AMOSTRAS="${3:-30}"
LIMITE_CPU="${4:-80}"
MAX_RSS_MB="${5:-0}"       # 0 = desativado; > 0 envia SIGTERM (kill -15) ao ultrapassar
APLICAR_RENICE="${6:-nao}" # "sim" aplica renice +10 ao ultrapassar limite de CPU
ALERTAS_LOG="${ALERTAS_LOG:-alertas.log}"

if [ -z "$ALVO" ]; then
  echo "Uso: $0 <PID|nome> [intervalo_s] [amostras] [limite_cpu] [max_rss_mb] [aplicar_renice:sim|nao]"
  exit 1
fi

# 1) Descobrir o PID do alvo
if [[ "$ALVO" =~ ^[0-9]+$ ]]; then
  PID="$ALVO"
else
  PID="$(pgrep -o "$ALVO" 2>/dev/null || true)"
fi

if [ -z "$PID" ] || ! kill -0 "$PID" 2>/dev/null; then
  echo "Processo '$ALVO' nao encontrado"
  exit 1
fi

# 2) Preparar o arquivo CSV de saida
NOME="$(ps -p "$PID" -o comm= 2>/dev/null | tr -d '[:space:]')"
NOME="${NOME:-processo}"
ARQ="medicoes_${NOME}_$(date +%Y%m%d_%H%M%S).csv"
echo "timestamp,pid,cpu,mem,rss_kb,threads,estado,load1m,mem_avail_mb" > "$ARQ"
echo "Monitorando $NOME (PID $PID) -> $ARQ"
echo "Parametros: intervalo=${INTERVALO}s amostras=${AMOSTRAS} limite_cpu=${LIMITE_CPU}% max_rss_mb=${MAX_RSS_MB} renice=${APLICAR_RENICE}"

RENICE_APLICADO=0

# 3) Laco de medicoes
for ((i=1; i<=AMOSTRAS; i++)); do
  if ! kill -0 "$PID" 2>/dev/null; then
    echo "Processo terminou"
    break
  fi

  # %CPU e %MEM via top em modo batch (fallback para ps se top nao estiver disponivel)
  if command -v top >/dev/null 2>&1; then
    read -r CPU MEM <<< "$(top -b -n 1 -p "$PID" 2>/dev/null | tail -1 | awk '{print $9, $10}')"
  else
    read -r CPU MEM <<< "$(ps -p "$PID" -o %cpu=,%mem= 2>/dev/null | awk '{print $1, $2}')"
  fi
  CPU="${CPU:-0.0}"
  MEM="${MEM:-0.0}"

  # RSS (KB), threads (nlwp) e estado via ps
  read -r RSS THR EST <<< "$(ps -p "$PID" -o rss=,nlwp=,stat= 2>/dev/null)"
  RSS="${RSS:-0}"
  THR="${THR:-1}"
  EST="${EST:-?}"

  # Contexto do sistema (desafio): load average 1 min e memoria disponivel em MB
  LOAD1M="$(cut -d' ' -f1 /proc/loadavg 2>/dev/null || echo 0.00)"
  MEM_AVAIL_MB="$(free -m 2>/dev/null | awk '/Mem:/{print $7}')"
  MEM_AVAIL_MB="${MEM_AVAIL_MB:-0}"

  HORA="$(date +%T)"
  echo "${HORA},${PID},${CPU},${MEM},${RSS},${THR},${EST},${LOAD1M},${MEM_AVAIL_MB}" >> "$ARQ"

  # 4) Gerenciamento e alertas
  if awk -v c="$CPU" -v l="$LIMITE_CPU" 'BEGIN{exit !(c>l)}'; then
    echo "[ALERTA] ${HORA} PID=${PID} (${NOME}) CPU=${CPU}% > ${LIMITE_CPU}% (load1m=${LOAD1M})" | tee -a "$ALERTAS_LOG"
    if [ "$APLICAR_RENICE" = "sim" ] && [ "$RENICE_APLICADO" -eq 0 ] && command -v renice >/dev/null 2>&1; then
      if renice +10 -p "$PID" >/dev/null 2>&1; then
        RENICE_APLICADO=1
        echo "[ACAO] ${HORA} renice +10 aplicado ao PID=${PID} (${NOME})" | tee -a "$ALERTAS_LOG"
      fi
    fi
  fi

  if [ "$MAX_RSS_MB" -gt 0 ] 2>/dev/null; then
    RSS_MB=$((RSS / 1024))
    if [ "$RSS_MB" -gt "$MAX_RSS_MB" ]; then
      echo "[ALERTA-MEMORIA] ${HORA} PID=${PID} (${NOME}) RSS=${RSS_MB}MB > ${MAX_RSS_MB}MB -> enviando SIGTERM (kill -15)" | tee -a "$ALERTAS_LOG"
      kill -15 "$PID" 2>/dev/null || true
      break
    fi
  fi

  if [ "$i" -lt "$AMOSTRAS" ]; then
    sleep "$INTERVALO"
  fi
done

# 5) Resumo estatistico seguro (evita division by zero se n == 0)
echo "--- Resumo ---"
awk -F, '
  NR>1 {
    c += $3; m += $5; n++;
    if ($3 > mx) mx = $3;
    if ($5 > m_mx) m_mx = $5;
    if ($6 > t) t = $6;
  }
  END {
    if (n == 0) {
      print "Amostras: 0 (processo encerrou antes da primeira coleta)";
      exit 0;
    }
    printf "Amostras: %d\n", n;
    printf "CPU media: %.1f%%  max: %.1f%%\n", c/n, mx;
    printf "RSS medio: %.0f KB  max: %.0f KB\n", m/n, m_mx;
    printf "Max threads: %d\n", t;
  }
' "$ARQ"
