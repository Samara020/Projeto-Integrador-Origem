import { readFileSync } from "fs";
import path from "path";
import prisma from "../src/lib/prisma";
import { dividirComandos } from "../src/lib/setup-db";

beforeAll(async () => {
  const dirSql = path.resolve(__dirname, "../../../database/sql");

  for (const arquivo of [
    "07_suporte_exclusao_logica_produto.sql",
    "08_integracao_persistencia.sql",
    "11_regras_integridade_complementares.sql",
    "12_indices_desempenho_consultas.sql",
    "13_fila_eventos_pedido.sql",
    "14_indices_catalogo_e_otimizacao.sql",
  ]) {
    const sql = readFileSync(path.join(dirSql, arquivo), "utf8").replace(/^\uFEFF/, "");

    for (const comando of dividirComandos(sql)) {
      await prisma.$executeRawUnsafe(comando);
    }
  }
}, 60000);

afterAll(async () => {
  await prisma.$disconnect();
});