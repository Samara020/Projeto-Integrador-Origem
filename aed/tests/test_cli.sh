#!/bin/sh
set -eu

cli=${1:-./bin/aed_cli}
saida=$(
  printf '%s\n' \
    '{"comando":"inserir","id":"1","produtoId":"PRD-1","nome":"Vaso de barro","quantidade":1,"prioridadeSaida":1}' \
    '{"comando":"solicitar_pedido","pedidoId":"PED-1","produtoId":"PRD-1","quantidade":2}' \
    '{"comando":"processar_pedido"}' \
    '{"comando":"listar_pedidos"}' \
    '{"comando":"remover","produtoId":"PRD-1"}' \
    '{"comando":"desfazer"}' \
    '{"comando":"consultar","produtoId":"PRD-1"}' |
    "$cli"
)

printf '%s\n' "$saida" | grep -Fq '"status":"ESTOQUE_INSUFICIENTE"'
printf '%s\n' "$saida" | grep -Fq '"pedidoId":"PED-1"'
printf '%s\n' "$saida" | grep -Fq '"desfeito":true'
printf '%s\n' "$saida" | grep -Fq '"nome":"Vaso de barro","quantidade":1'

echo "Teste de integracao da CLI AED passou."
