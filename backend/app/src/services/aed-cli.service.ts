import { ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createInterface, Interface } from "node:readline";
import path from "node:path";

export type ComandoAed = Record<string, string | number | null>;

export type RespostaAed = {
  ok: boolean;
  [campo: string]: unknown;
};

type RespostaPendente = {
  resolve: (resposta: RespostaAed) => void;
  reject: (erro: Error) => void;
};

function ehRespostaAed(valor: unknown): valor is RespostaAed {
  return (
    typeof valor === "object" &&
    valor !== null &&
    "ok" in valor &&
    typeof valor.ok === "boolean"
  );
}

export class AedCliService {
  private processo: ChildProcessWithoutNullStreams | null = null;
  private leitor: Interface | null = null;
  private respostaPendente: RespostaPendente | null = null;
  private fila: Promise<void> = Promise.resolve();
  private stderr = "";

  constructor(
    private readonly caminhoExecutavel =
      process.env.AED_CLI_PATH ?? path.resolve(__dirname, "../../../../aed/bin/aed_cli")
  ) {}

  executar(comando: ComandoAed): Promise<RespostaAed> {
    const resposta = this.fila.then(() => this.enviar(comando));
    this.fila = resposta.then(
      () => undefined,
      () => undefined
    );
    return resposta;
  }

  async fechar(): Promise<void> {
    await this.fila;
    const processo = this.processo;
    if (!processo) return;

    this.leitor?.close();
    this.leitor = null;
    const encerrado = new Promise<void>((resolve) => {
      if (processo.exitCode !== null || processo.signalCode !== null) {
        resolve();
        return;
      }
      processo.once("close", () => resolve());
    });
    processo.stdin.end();
    await encerrado;
    if (this.processo === processo) this.processo = null;
  }

  private enviar(comando: ComandoAed): Promise<RespostaAed> {
    const processo = this.obterProcesso();
    return new Promise((resolve, reject) => {
      this.respostaPendente = { resolve, reject };
      const linha = `${JSON.stringify(comando)}\n`;
      processo.stdin.write(linha, (erro) => {
        if (erro) this.rejeitarPendente(erro);
      });
    });
  }

  private obterProcesso(): ChildProcessWithoutNullStreams {
    if (this.processo && this.processo.exitCode === null && this.processo.signalCode === null) {
      return this.processo;
    }

    this.stderr = "";
    const processo = spawn(this.caminhoExecutavel, [], { stdio: "pipe" });
    this.processo = processo;
    this.leitor = createInterface({ input: processo.stdout });
    this.leitor.on("line", (linha) => this.resolverPendente(linha));
    processo.stderr.on("data", (trecho: Buffer) => {
      this.stderr = `${this.stderr}${trecho.toString("utf8")}`.slice(-2048);
    });
    processo.on("error", (erro) => this.rejeitarPendente(erro));
    processo.on("close", (codigo, sinal) => {
      this.rejeitarPendente(
        new Error(
          `Processo AED encerrou (codigo=${codigo}, sinal=${sinal})${
            this.stderr ? `: ${this.stderr.trim()}` : ""
          }`
        )
      );
      if (this.processo === processo) this.processo = null;
      this.leitor = null;
    });
    return processo;
  }

  private resolverPendente(linha: string): void {
    const pendente = this.respostaPendente;
    if (!pendente) {
      this.rejeitarPendente(new Error("O processo AED produziu uma resposta sem comando pendente."));
      return;
    }

    this.respostaPendente = null;
    try {
      const resposta: unknown = JSON.parse(linha);
      if (!ehRespostaAed(resposta)) {
        throw new Error("Resposta do processo AED fora do formato esperado.");
      }
      pendente.resolve(resposta);
    } catch (erro) {
      pendente.reject(
        erro instanceof Error ? erro : new Error("Resposta JSON inválida do processo AED.")
      );
    }
  }

  private rejeitarPendente(erro: Error): void {
    const pendente = this.respostaPendente;
    this.respostaPendente = null;
    pendente?.reject(erro);
  }
}

export const aedCliService = new AedCliService();
