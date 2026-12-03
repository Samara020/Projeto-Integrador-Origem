import { execFileSync } from "node:child_process";
import path from "node:path";
import { AedCliService } from "../src/services/aed-cli.service";

const raizRepositorio = path.resolve(__dirname, "../../..");
const caminhoExecutavel = path.join(raizRepositorio, "aed/bin/aed_cli");

describe("adaptador JSON Lines do motor AED C++", () => {
  let aed: AedCliService;

  beforeAll(() => {
    execFileSync("make", ["-C", path.join(raizRepositorio, "aed"), "aed_cli"], {
      stdio: "pipe",
    });
  });

  beforeEach(() => {
    aed = new AedCliService(caminhoExecutavel);
  });

  afterEach(async () => {
    await aed.fechar();
  });

  test("mantém o estado do processo C++ entre comandos e responde JSON", async () => {
    await expect(
      aed.executar({
        comando: "inserir",
        id: "adapter-1",
        produtoId: "sku-adapter-1",
        nome: "Produto de integração",
        quantidade: 3,
        prioridadeSaida: 2,
        validade: null,
      })
    ).resolves.toMatchObject({ ok: true, comando: "inserir" });

    const respostas = await Promise.all([
      aed.executar({ comando: "consultar", produtoId: "sku-adapter-1" }),
      aed.executar({ comando: "listar" }),
    ]);

    expect(respostas[0]).toMatchObject({
      ok: true,
      produto: { produtoId: "sku-adapter-1", quantidade: 3 },
    });
    expect(respostas[1]).toMatchObject({
      ok: true,
      produtos: [{ produtoId: "sku-adapter-1" }],
    });
  });

  test("rejeita claramente quando o executável AED não está disponível", async () => {
    const ausente = new AedCliService(path.join(raizRepositorio, "aed/bin/nao-existe"));
    await expect(ausente.executar({ comando: "listar" })).rejects.toThrow();
    await ausente.fechar();
  });
});
