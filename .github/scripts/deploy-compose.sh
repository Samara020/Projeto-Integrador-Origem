#!/usr/bin/env bash
set -Eeuo pipefail

deploy_path="${1:?Informe o diretório de deploy}"
release_tag="${IMAGE_TAG:?IMAGE_TAG ausente}"
unset IMAGE_TAG
cd "$deploy_path"

if [[ ! -f .env || ! -f compose.deploy.yaml ]]; then
  echo "O host precisa ter .env e compose.deploy.yaml configurados." >&2
  exit 1
fi

if [[ ! "$release_tag" =~ ^[0-9a-f]{40}$ ]]; then
  echo "IMAGE_TAG não é um SHA Git de 40 caracteres." >&2
  exit 1
fi

compose=(docker compose --env-file .env -f compose.deploy.yaml)

ler_tag_atual() {
  sed -n 's/^IMAGE_TAG=//p' .env | tail -n 1
}

gravar_tag() {
  local tag="$1"
  if grep -q '^IMAGE_TAG=' .env; then
    sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$tag/" .env
  else
    printf '\nIMAGE_TAG=%s\n' "$tag" >> .env
  fi
}

limpar_login_registry() {
  if ! docker logout ghcr.io; then
    echo "Aviso: não foi possível limpar as credenciais locais do GHCR." >&2
  fi
}

tag_anterior="$(ler_tag_atual)"
if [[ "$tag_anterior" == "$release_tag" ]]; then
  if curl -fsS --max-time 5 http://127.0.0.1:4000/health >/dev/null &&
    curl -fsS --max-time 5 http://127.0.0.1:3000/ >/dev/null; then
    echo "A versão $release_tag já está implantada e saudável."
    exit 0
  fi
  echo "A versão configurada já é $release_tag e não há uma tag anterior distinta." >&2
  exit 1
fi

printf '%s' "$GHCR_READ_TOKEN" |
  docker login ghcr.io --username "$GHCR_USERNAME" --password-stdin
trap limpar_login_registry EXIT

gravar_tag "$release_tag"
if ! "${compose[@]}" pull; then
  echo "Falha ao baixar as imagens; os containers atuais não foram alterados." >&2
  if [[ -n "$tag_anterior" ]]; then
    gravar_tag "$tag_anterior"
  fi
  exit 1
fi

deploy_ok=false
if "${compose[@]}" up -d --remove-orphans --wait --wait-timeout 180; then
  if curl -fsS --max-time 5 http://127.0.0.1:4000/health >/dev/null &&
    curl -fsS --max-time 5 http://127.0.0.1:3000/ >/dev/null; then
    deploy_ok=true
  fi
fi

if [[ "$deploy_ok" == true ]]; then
  printf '%s\n' "$release_tag" > .last-good-image-tag
  echo "Deploy $release_tag saudável."
  exit 0
fi

echo "Healthcheck falhou após atualizar para $release_tag." >&2
if [[ -z "$tag_anterior" ]]; then
  echo "Não há versão anterior; removendo a implantação inicial incompleta." >&2
  "${compose[@]}" down --remove-orphans
  exit 1
fi

echo "Restaurando a versão anterior $tag_anterior." >&2
gravar_tag "$tag_anterior"
if "${compose[@]}" pull &&
  "${compose[@]}" up -d --remove-orphans --wait --wait-timeout 180 &&
  curl -fsS --max-time 5 http://127.0.0.1:4000/health >/dev/null &&
  curl -fsS --max-time 5 http://127.0.0.1:3000/ >/dev/null; then
  echo "Rollback para $tag_anterior concluído; o deploy foi marcado como falha." >&2
  exit 1
fi

echo "ERRO: rollback não restaurou os healthchecks; intervenção operacional necessária." >&2
exit 2
