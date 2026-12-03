import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { sign } from "jsonwebtoken";

process.env.JWT_SECRET = process.env.JWT_SECRET ?? "segredo-teste-sessao-sv";

const queryRawMock = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const executeRawMock = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock("../src/lib/prisma", () => ({
  __esModule: true,
  default: {
    $queryRawUnsafe: (...args: unknown[]) => queryRawMock(...args),
    $executeRawUnsafe: (...args: unknown[]) => executeRawMock(...args),
  },
}));

import { gerarToken, verificarToken } from "../src/lib/jwt";
import { invalidarSessoesUsuario, sessaoUsuarioInvalidada } from "../src/lib/revogacao-token";

describe("Versão de sessão (sv) e remoção da exceção para tokens legados", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    executeRawMock.mockResolvedValue(1);
  });

  test("TC15 · verificarToken rejeita token legado sem claim sv com 401", () => {
    const tokenLegado = sign(
      { id: "42", papel: "COMPRADOR" },
      Buffer.from(process.env.JWT_SECRET!),
      { expiresIn: "1h" }
    );

    expect(() => verificarToken(tokenLegado)).toThrow("Token de autenticação inválido.");
  });

  test.each([0, -1, 1.5, "1", null])(
    "verificarToken rejeita claim sv inválido (%p) com 401",
    (svInvalido) => {
      const tokenInvalido = sign(
        { id: "42", papel: "COMPRADOR", sv: svInvalido },
        Buffer.from(process.env.JWT_SECRET!),
        { expiresIn: "1h" }
      );

      expect(() => verificarToken(tokenInvalido)).toThrow("Token de autenticação inválido.");
    }
  );

  test("gerarToken sempre emite sv inteiro positivo e verificarToken o preserva", () => {
    const token = gerarToken({ id: "42", papel: "ARTESAO", sv: 3 });
    const dados = verificarToken(token);

    expect(dados.id).toBe("42");
    expect(dados.papel).toBe("ARTESAO");
    expect(dados.sv).toBe(3);
  });

  test("TC15 · sessaoUsuarioInvalidada rejeita token legado sem sv sem nem consultar o banco", async () => {
    const agora = Math.floor(Date.now() / 1000);

    await expect(sessaoUsuarioInvalidada("42", agora + 60, undefined)).resolves.toBe(true);
    await expect(sessaoUsuarioInvalidada("42", agora + 120, 0)).resolves.toBe(true);
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  test("TC15 · sessaoUsuarioInvalidada invalida token antigo (sv=1) no mesmo segundo da redefinição e aceita novo login (sv=2)", async () => {
    const mesmoSegundo = Math.floor(Date.now() / 1000);

    // A checagem das tabelas consulta o catálogo do banco antes de qualquer escrita.
    queryRawMock.mockResolvedValueOnce([
      { tokens_existe: true, sessoes_existe: true, coluna_versao_existe: true },
    ]);
    await invalidarSessoesUsuario("42");

    queryRawMock.mockResolvedValueOnce([{ invalidado_ate: mesmoSegundo, versao_sessao: 2 }]);
    await expect(sessaoUsuarioInvalidada("42", mesmoSegundo, 1)).resolves.toBe(true);

    queryRawMock.mockResolvedValueOnce([{ invalidado_ate: mesmoSegundo, versao_sessao: 2 }]);
    await expect(sessaoUsuarioInvalidada("42", mesmoSegundo, 2)).resolves.toBe(false);

    // Também rejeita sv forjado superior à versão atual.
    queryRawMock.mockResolvedValueOnce([]);
    await expect(sessaoUsuarioInvalidada("42", mesmoSegundo, 2)).resolves.toBe(true);
  });
});
