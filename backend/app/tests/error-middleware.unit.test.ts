import express from "express";
import request from "supertest";
import { Prisma } from "@prisma/client";
import { tratarErro } from "../src/middleware/error";

describe("Middleware de tratamento de erros de persistencia", () => {
  test.each([
    ["P2002", 409, "Registro duplicado."],
    ["P2003", 400, "Referencia invalida."],
    ["P2025", 404, "Recurso nao encontrado."],
  ])("trata o erro Prisma %s com HTTP %i", async (codigo, status, mensagem) => {
    const app = express();

    app.get("/teste", (_req, _res, next) => {
      next(
        new Prisma.PrismaClientKnownRequestError("Erro de teste", {
          code: codigo,
          clientVersion: "5.22.0",
        })
      );
    });

    app.use(tratarErro);

    const resposta = await request(app)
      .get("/teste")
      .expect(status);

    expect(resposta.body).toEqual({ mensagem });
  });

  test("erro inesperado retorna HTTP 500 sem expor detalhes internos", async () => {
    const app = express();
    const consoleMock = jest.spyOn(console, "error").mockImplementation(() => {});

    app.get("/teste", (_req, _res, next) => {
      next(new Error("Detalhe interno de persistencia"));
    });

    app.use(tratarErro);

    try {
      const resposta = await request(app)
        .get("/teste")
        .expect(500);

      expect(resposta.body).toEqual({
        mensagem: "Erro interno do servidor.",
      });
    } finally {
      consoleMock.mockRestore();
    }
  });
});
