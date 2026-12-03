#!/usr/bin/env bash
# setup-ec2-al2023.sh - Prepara uma instancia EC2 gratuita (Amazon Linux 2023)
# para rodar o Projeto Integrador Origem (App + Coletor 3 Niveis + monitor.sh).
#
# Uso na EC2:
#   chmod +x infra/aws/setup-ec2-al2023.sh
#   sudo ./infra/aws/setup-ec2-al2023.sh

set -euo pipefail

echo "=== [1/5] Atualizando pacotes e instalando ferramentas base (Amazon Linux 2023) ==="
dnf update -y
dnf install -y docker git procps-ng psmisc util-linux python3 tar gzip

# stress-ng pode nao existir no repositorio padrao da AL2023; nao aborta se ausente
dnf install -y stress-ng || echo "[Aviso] stress-ng indisponivel; use scripts/carga_threads.py para carga."

echo "=== [2/5] Configurando Docker Engine e Docker Compose v2 ==="
systemctl enable --now docker
usermod -aG docker ec2-user || true

if ! docker compose version >/dev/null 2>&1; then
  mkdir -p /usr/local/lib/docker/cli-plugins
  ARCH="$(uname -m)"
  curl -fsSL "https://github.com/docker/compose/releases/download/v2.32.4/docker-compose-linux-${ARCH}" \
    -o /usr/local/lib/docker/cli-plugins/docker-compose
  chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
fi

echo "=== [3/5] Criando swap de 2 GB para proteger instancias Free Tier (t2.micro/t3.micro) ==="
if ! swapon --show | grep -q "/swapfile"; then
  dd if=/dev/zero of=/swapfile bs=128M count=16 status=progress
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q "^/swapfile " /etc/fstab; then
    echo "/swapfile swap swap defaults 0 0" >> /etc/fstab
  fi
fi

echo "=== [4/5] Detectando IP publico da instancia EC2 (IMDSv2) ==="
TOKEN="$(curl -fsS -X PUT 'http://169.254.169.254/latest/api/token' \
  -H 'X-aws-ec2-metadata-token-ttl-seconds: 21600' 2>/dev/null || true)"
PUBLIC_IP=""
if [ -n "$TOKEN" ]; then
  PUBLIC_IP="$(curl -fsS -H "X-aws-ec2-metadata-token: $TOKEN" \
    'http://169.254.169.254/latest/meta-data/public-ipv4' 2>/dev/null || true)"
fi
PUBLIC_IP="${PUBLIC_IP:-SEU_IP_PUBLICO_EC2}"

echo "=== [5/5] Gerando .env inicial (se ainda nao existir) ==="
if [ ! -f .env ]; then
  PG_PASS="$(openssl rand -hex 16)"
  JWT_KEY="$(openssl rand -hex 32)"
  IA_KEY="$(openssl rand -hex 16)"
  cat > .env <<EOF
POSTGRES_PASSWORD=${PG_PASS}
JWT_SECRET=${JWT_KEY}
RECOMENDACAO_API_KEY=${IA_KEY}
PUBLIC_SITE_URL=http://${PUBLIC_IP}:3000
PUBLIC_API_URL=http://${PUBLIC_IP}:4000
EOF
  chmod 600 .env
  chown ec2-user:ec2-user .env || true
  echo "Arquivo .env criado com PUBLIC_SITE_URL=http://${PUBLIC_IP}:3000"
else
  echo "Arquivo .env ja existe; mantido sem alteracoes."
fi

echo ""
echo "Setup concluido! Proximos passos (faca logout/login ou rode 'newgrp docker'):"
echo "  1. Libere no Security Group da EC2 as portas TCP: 22 (SSH), 3000 (Frontend), 4000 (API), 4100 (Coletor opcional)."
echo "  2. Suba a aplicacao completa: docker compose -f compose.aws.yaml up -d --build"
echo "  3. Acesse o site em http://${PUBLIC_IP}:3000 e o painel em http://${PUBLIC_IP}:3000/painel/admin/monitoramento"
