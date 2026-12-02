if (process.env.VERCEL !== "1" && process.env.ORIGEM_VERCEL_CONTAINER !== "1") {
  require("dotenv/config");
}

import prisma from "./lib/prisma";
import { prepararBanco } from "./lib/setup-db";
import { sanitizarMensagemErro } from "./services/eventos-pedido.contract";
import { WorkerFilaPedidos } from "./services/processador-eventos-pedido.service";

async function iniciarWorker(): Promise<void> {
  await prepararBanco();

  const worker = new WorkerFilaPedidos();
  let encerrando = false;

  const encerrarGraciosamente = async (sinal: string) => {
    if (encerrando) return;
    encerrando = true;
    console.info(`[worker-pedidos] Sinal ${sinal} recebido; encerrando ciclo em andamento...`);
    await worker.parar();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void encerrarGraciosamente("SIGINT");
  });
  process.on("SIGTERM", () => {
    void encerrarGraciosamente("SIGTERM");
  });

  worker.iniciar();
}

iniciarWorker().catch(async (erro) => {
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  console.error(
    `[worker-pedidos] Falha fatal ao iniciar worker: ${sanitizarMensagemErro(mensagem)}`
  );
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
