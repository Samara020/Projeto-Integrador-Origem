#!/usr/bin/env python3
"""Compara somente os metadados disponíveis no inventário de produção."""
import json
from pathlib import Path

BASE = Path(__file__).resolve().parent
producao = json.loads((BASE / "supabase-catalogo.json").read_text())
assert len(producao["tabelas"]) == producao["totalTabelas"]

tipos = {
    "int4": "integer",
    "int2": "smallint",
    "int8": "bigint",
    "varchar": "character varying",
    "bpchar": "character",
    "bool": "boolean",
    "timestamp": "timestamp without time zone",
}

prod_colunas = {}
prod_constraints = {}
for tabela in producao["tabelas"]:
    nome = tabela["tabela"]
    for item in tabela["colunas"].split(", "):
        coluna, tipo = item.split(":")
        obrigatoria = tipo.endswith("!")
        tipo = tipo.removesuffix("!")
        prod_colunas[(nome, coluna)] = (tipos.get(tipo, tipo), "NO" if obrigatoria else "YES")
    for item in tabela["restricoes"].split(", "):
        restricao, tipo = item.rsplit(":", 1)
        prod_constraints[(nome, restricao)] = tipo

assert len(prod_constraints) == producao["totalRestricoes"]
local_colunas = {}
local_constraints = {}
for linha in (BASE / "objetos-card52_legado.txt").read_text().splitlines():
    classe, tabela, nome, atributo, definicao = linha.split("|", 4)
    if classe == "coluna":
        local_colunas[(tabela, nome)] = (definicao, atributo)
    elif classe == "constraint":
        local_constraints[(tabela, nome)] = atributo

def secao(titulo, entradas):
    print(f"\n## {titulo} ({len(entradas)})")
    for entrada in entradas:
        print(entrada)

prod_tabelas = {item["tabela"] for item in producao["tabelas"]}
local_tabelas = {tabela for tabela, _ in local_colunas}
secao("Tabelas somente na release bootstrap", sorted(local_tabelas - prod_tabelas))
secao("Tabelas somente no inventário de produção", sorted(prod_tabelas - local_tabelas))
secao("Colunas somente na release bootstrap", [
    f"{t}.{c}: {local_colunas[(t,c)]}" for t, c in sorted(local_colunas.keys() - prod_colunas.keys())
])
secao("Colunas somente no inventário de produção", [
    f"{t}.{c}: {prod_colunas[(t,c)]}" for t, c in sorted(prod_colunas.keys() - local_colunas.keys())
])
secao("Colunas comuns com tipo básico ou nulidade diferentes", [
    f"{t}.{c}: release={local_colunas[(t,c)]}; produção={prod_colunas[(t,c)]}"
    for t, c in sorted(prod_colunas.keys() & local_colunas.keys())
    if prod_colunas[(t,c)] != local_colunas[(t,c)]
])
secao("Constraints somente na release bootstrap", [
    f"{t}.{c}: {local_constraints[(t,c)]}" for t, c in sorted(local_constraints.keys() - prod_constraints.keys())
])
secao("Constraints somente no inventário de produção", [
    f"{t}.{c}: {prod_constraints[(t,c)]}" for t, c in sorted(prod_constraints.keys() - local_constraints.keys())
])
secao("Constraints comuns com tipos diferentes", [
    f"{t}.{c}: release={local_constraints[(t,c)]}; produção={prod_constraints[(t,c)]}"
    for t, c in sorted(prod_constraints.keys() & local_constraints.keys())
    if prod_constraints[(t,c)] != local_constraints[(t,c)]
])
print("\nNOTA: nomes e tipos não comprovam definição, validação ou equivalência.")
