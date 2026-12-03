jest.mock("../src/lib/prisma", () => ({
  __esModule: true,
  default: {
    $executeRawUnsafe: jest.fn().mockResolvedValue(0),
    $queryRawUnsafe: jest.fn(),
  },
}));

import prisma from "../src/lib/prisma";
import { sessaoUsuarioInvalidada } from "../src/lib/revogacao-token";

const consultar = prisma.$queryRawUnsafe as jest.Mock;
const CORTE = 1_700_000_000;

const comInvalidacao = (versaoSessao: number) =>
  consultar.mockResolvedValue([{ invalidado_ate: CORTE, versao_sessao: versaoSessao }]);

describe("TC11 · sessão invalidada após troca de senha (Card #17)", () => {
  beforeEach(() => consultar.mockReset());

  test("usuário sem invalidação aceita token com sv e rejeita token legado sem sv", async () => {
    consultar.mockResolvedValue([]);
    await expect(sessaoUsuarioInvalidada("1", CORTE, 1)).resolves.toBe(false);
    await expect(sessaoUsuarioInvalidada("1", CORTE)).resolves.toBe(true);
  });

  test("token com sv só vale na versão atual", async () => {
    comInvalidacao(3);
    await expect(sessaoUsuarioInvalidada("1", CORTE, 3)).resolves.toBe(false);
    await expect(sessaoUsuarioInvalidada("1", CORTE, 2)).resolves.toBe(true);
    await expect(sessaoUsuarioInvalidada("1", CORTE, 4)).resolves.toBe(true);
  });

  test.each([
    ["antes do corte", CORTE - 1],
    ["no mesmo segundo do corte", CORTE],
    ["depois do corte", CORTE + 1],
    ["sem iat", undefined],
  ])("token legado sem sv emitido %s é rejeitado", async (_caso, iat) => {
    comInvalidacao(2);
    await expect(sessaoUsuarioInvalidada("1", iat)).resolves.toBe(true);
  });

  test("token legado no mesmo segundo é rejeitado mesmo em registro antigo com versão 1", async () => {
    comInvalidacao(1);
    await expect(sessaoUsuarioInvalidada("1", CORTE)).resolves.toBe(true);
  });
});
