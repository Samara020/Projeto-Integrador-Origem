import request from "supertest";
import { criarApp } from "../src/index";
import prisma from "../src/lib/prisma";
import {
  criarCategoria,
  criarLoja,
  criarProduto,
  criarUsuario,
  criarUsuarioArtesao,
  gerarToken,
  limparBanco,
} from "./helpers";

const app = criarApp();

const envUrlOriginal = process.env.RECOMENDACAO_API_URL;

type ProdutoRecomendado = {
  id: string | number;
};

type EstadoProduto =
  | "APROVADA"
  | "REPROVADA"
  | "PENDENTE";

async function confirmarBancoDeTeste() {
  const urlTeste = process.env.DATABASE_URL_TEST;

  if (!urlTeste) {
    throw new Error(
      "Execução bloqueada: DATABASE_URL_TEST não definida."
    );
  }

  const bancoEsperado = decodeURIComponent(
    new URL(urlTeste).pathname.slice(1)
  );

  if (
    !bancoEsperado ||
    ["origem_db", "postgres", "template0", "template1"].includes(
      bancoEsperado.toLowerCase()
    )
  ) {
    throw new Error(
      "Execução bloqueada: banco de testes inválido."
    );
  }

  const resultado = await prisma.$queryRaw<
    { banco: string }[]
  >`SELECT current_database() AS banco`;

  if (resultado[0]?.banco !== bancoEsperado) {
    throw new Error(
      "Execução bloqueada: o banco conectado não corresponde ao banco de testes configurado."
    );
  }
}

async function alterarValidacao(
  produtoId: number,
  status: "APROVADA" | "REPROVADA"
) {
  const admin = await criarUsuario("ADMINISTRADOR");

  const resposta = await request(app)
    .put(`/admin/produtos/${produtoId}/validacao`)
    .set(
      "Authorization",
      `Bearer ${gerarToken(admin.id, "ADMINISTRADOR")}`
    )
    .send({
      status,
      justificativa: "Validação automatizada do cartão 19.",
    })
    .expect(200);

  expect(resposta.body.statusValidacao).toBe(status);

  const persistido = await prisma.produto.findUniqueOrThrow({
    where: { id: produtoId },
  });

  expect(persistido.statusValidacao).toBe(status);

  return persistido;
}

async function prepararCatalogo() {
  const categoria = await criarCategoria(
    "Categoria de auditoria Card 19"
  );

  const artesao = await criarUsuarioArtesao();

  const loja = await criarLoja(
    artesao.id,
    "Loja de auditoria Card 19"
  );

  const referencia = await criarProduto(
    categoria.id,
    loja.id,
    {
      nome: "Produto de referência",
      tecnica: "Cerâmica",
      estoque: 10,
    }
  );

  const aprovado = await criarProduto(
    categoria.id,
    loja.id,
    {
      nome: "Produto aprovado",
      tecnica: "Cerâmica",
      estoque: 10,
    }
  );

  const candidato = await criarProduto(
    categoria.id,
    loja.id,
    {
      nome: "Produto candidato",
      tecnica: "Cerâmica",
      estoque: 10,
    }
  );

  for (const produto of [
    referencia,
    aprovado,
    candidato,
  ]) {
    await prisma.produto.update({
      where: { id: produto.id },
      data: {
        statusValidacao: "PENDENTE",
        seloAtivo: false,
      },
    });

    await alterarValidacao(produto.id, "APROVADA");
  }

  return {
    referencia,
    aprovado,
    candidato,
  };
}

async function consultarRecomendacoes(produtoId: number) {
  const resposta = await request(app)
    .get("/produtos/recomendacoes")
    .query({
      produtoId: String(produtoId),
      limite: 20,
    })
    .expect(200);

  expect(
    resposta.headers["x-recomendacao-fonte"]
  ).toBe("baseline");

  expect(
    Array.isArray(resposta.body.recomendados)
  ).toBe(true);

  expect(
    Array.isArray(resposta.body.produtosRecomendados)
  ).toBe(true);

  const ids = resposta.body.recomendados.map(
    (produto: ProdutoRecomendado) => String(produto.id)
  );

  const idsAlternativos =
    resposta.body.produtosRecomendados.map(
      (produto: ProdutoRecomendado) => String(produto.id)
    );

  expect(idsAlternativos).toEqual(ids);
  expect(ids).not.toContain(String(produtoId));
  expect(new Set(ids).size).toBe(ids.length);

  return ids;
}

async function verificarEstado(
  produtoId: number,
  estado: EstadoProduto
) {
  const produto = await prisma.produto.findUniqueOrThrow({
    where: { id: produtoId },
  });

  expect(produto.statusValidacao).toBe(estado);
}

describe(
  "Card 19 - Persistência e elegibilidade das recomendações",
  () => {
    beforeAll(async () => {
      await confirmarBancoDeTeste();
    });

    beforeEach(async () => {
      await confirmarBancoDeTeste();
      await limparBanco();

      delete process.env.RECOMENDACAO_API_URL;
    });

    afterEach(async () => {
      if (envUrlOriginal === undefined) {
        delete process.env.RECOMENDACAO_API_URL;
      } else {
        process.env.RECOMENDACAO_API_URL =
          envUrlOriginal;
      }

      await confirmarBancoDeTeste();
      await limparBanco();
    });

    test(
      "TP01 - recomenda produto aprovado e disponível no PostgreSQL",
      async () => {
        const { referencia, aprovado, candidato } =
          await prepararCatalogo();

        await verificarEstado(
          aprovado.id,
          "APROVADA"
        );

        const ids = await consultarRecomendacoes(
          referencia.id
        );

        expect(ids).toContain(String(aprovado.id));
        expect(ids).toContain(String(candidato.id));
      }
    );

    test(
      "TP02 - exclui produto reprovado persistido no PostgreSQL",
      async () => {
        const { referencia, aprovado, candidato } =
          await prepararCatalogo();

        await alterarValidacao(
          candidato.id,
          "REPROVADA"
        );

        await verificarEstado(
          candidato.id,
          "REPROVADA"
        );

        const ids = await consultarRecomendacoes(
          referencia.id
        );

        expect(ids).toContain(String(aprovado.id));
        expect(ids).not.toContain(
          String(candidato.id)
        );
      }
    );

    test(
      "TP03 - exclui produto pendente de validação",
      async () => {
        const { referencia, aprovado, candidato } =
          await prepararCatalogo();

        await prisma.produto.update({
          where: { id: candidato.id },
          data: {
            statusValidacao: "PENDENTE",
            seloAtivo: false,
          },
        });

        await verificarEstado(
          candidato.id,
          "PENDENTE"
        );

        const ids = await consultarRecomendacoes(
          referencia.id
        );

        expect(ids).toContain(String(aprovado.id));
        expect(ids).not.toContain(
          String(candidato.id)
        );
      }
    );

    test(
      "TP04 - exclui produto pausado",
      async () => {
        const { referencia, aprovado, candidato } =
          await prepararCatalogo();

        const persistido = await prisma.produto.update({
          where: { id: candidato.id },
          data: { pausado: true },
        });

        expect(persistido.pausado).toBe(true);

        const ids = await consultarRecomendacoes(
          referencia.id
        );

        expect(ids).toContain(String(aprovado.id));
        expect(ids).not.toContain(
          String(candidato.id)
        );
      }
    );

    test(
      "TP05 - exclui produto removido logicamente",
      async () => {
        const { referencia, aprovado, candidato } =
          await prepararCatalogo();

        const persistido = await prisma.produto.update({
          where: { id: candidato.id },
          data: { excluido: true },
        });

        expect(persistido.excluido).toBe(true);

        const ids = await consultarRecomendacoes(
          referencia.id
        );

        expect(ids).toContain(String(aprovado.id));
        expect(ids).not.toContain(
          String(candidato.id)
        );
      }
    );

    test(
      "TP06 - exclui produto com estoque zerado",
      async () => {
        const { referencia, aprovado, candidato } =
          await prepararCatalogo();

        const alteracao = await prisma.estoque.updateMany({
          where: { produtoId: candidato.id },
          data: { quantidadeDisponivel: 0 },
        });

        expect(alteracao.count).toBe(1);

        const ids = await consultarRecomendacoes(
          referencia.id
        );

        expect(ids).toContain(String(aprovado.id));
        expect(ids).not.toContain(
          String(candidato.id)
        );
      }
    );

    test(
      "TP07 - remove das recomendações produto posteriormente reprovado",
      async () => {
        const { referencia, aprovado, candidato } =
          await prepararCatalogo();

        const antes = await consultarRecomendacoes(
          referencia.id
        );

        expect(antes).toContain(
          String(candidato.id)
        );

        await alterarValidacao(
          candidato.id,
          "REPROVADA"
        );

        const depois = await consultarRecomendacoes(
          referencia.id
        );

        expect(depois).toContain(
          String(aprovado.id)
        );

        expect(depois).not.toContain(
          String(candidato.id)
        );
      }
    );

    test(
      "TP08 - exclui produto já reprovado na primeira consulta do cenário",
      async () => {
        const { referencia, aprovado, candidato } =
          await prepararCatalogo();

        await alterarValidacao(
          candidato.id,
          "REPROVADA"
        );

        await verificarEstado(
          candidato.id,
          "REPROVADA"
        );

        const primeiraConsulta =
          await consultarRecomendacoes(
            referencia.id
          );

        expect(primeiraConsulta).toContain(
          String(aprovado.id)
        );

        expect(primeiraConsulta).not.toContain(
          String(candidato.id)
        );
      }
    );

    test(
      "TP09 - consultas sucessivas respeitam alterações persistidas",
      async () => {
        const { referencia, aprovado, candidato } =
          await prepararCatalogo();

        const primeira = await consultarRecomendacoes(
          referencia.id
        );

        expect(primeira).toContain(
          String(candidato.id)
        );

        await prisma.produto.update({
          where: { id: candidato.id },
          data: { pausado: true },
        });

        const segunda = await consultarRecomendacoes(
          referencia.id
        );

        expect(segunda).not.toContain(
          String(candidato.id)
        );

        await prisma.produto.update({
          where: { id: candidato.id },
          data: { pausado: false },
        });

        const terceira = await consultarRecomendacoes(
          referencia.id
        );

        expect(terceira).toContain(
          String(candidato.id)
        );

        await alterarValidacao(
          candidato.id,
          "REPROVADA"
        );

        const quarta = await consultarRecomendacoes(
          referencia.id
        );

        expect(quarta).toContain(
          String(aprovado.id)
        );

        expect(quarta).not.toContain(
          String(candidato.id)
        );
      }
    );
  }
);
