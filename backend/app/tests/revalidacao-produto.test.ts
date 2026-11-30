import request from "supertest";
import { criarApp } from "../src/index";
import prisma from "../src/lib/prisma";
import {
  criarUsuarioArtesao,
  criarLoja,
  criarCategoria,
  criarProduto,
  gerarToken,
  limparBanco,
} from "./helpers";

const app = criarApp();

describe("Revalidacao da persistencia de Produto", () => {
  beforeEach(limparBanco);
  afterAll(limparBanco);

  async function prepararProduto() {
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);
    const categoria = await criarCategoria();
    const produto = await criarProduto(categoria.id, loja.id);
    const token = gerarToken(artesao.id, "ARTESAO");

    return { produto, token };
  }

  const campos = {
    sku: "ORG-REVALIDACAO-001",
    material: "Barro vermelho",
    dimensoes: "30 x 20 x 10 cm",
    peso: 2.5,
    certificado: "certificado.pdf",
    informacoesOrigem: "Caruaru, Pernambuco",
    prazoProducaoDias: 15,
    capacidadeProducao: 6,
  };

  test("atualiza e persiste os oito campos de Produto no PostgreSQL", async () => {
    const { produto, token } = await prepararProduto();

    await request(app)
      .put(`/produtos/${produto.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send(campos)
      .expect(200);

    const registro = await prisma.produto.findUniqueOrThrow({
      where: { id: produto.id },
    });

    expect({
      sku: registro.sku,
      material: registro.material,
      dimensoes: registro.dimensoes,
      peso: Number(registro.peso),
      certificado: registro.certificado,
      informacoesOrigem: registro.informacoesOrigem,
      prazoProducaoDias: registro.prazoProducaoDias,
      capacidadeProducao: registro.capacidadeProducao,
    }).toEqual(campos);
  });

  test("atualizacao parcial preserva os oito campos anteriormente gravados", async () => {
    const { produto, token } = await prepararProduto();

    await request(app)
      .put(`/produtos/${produto.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send(campos)
      .expect(200);

    await request(app)
      .put(`/produtos/${produto.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ preco: 250 })
      .expect(200);

    const registro = await prisma.produto.findUniqueOrThrow({
      where: { id: produto.id },
    });

    expect(Number(registro.preco)).toBe(250);

    expect({
      sku: registro.sku,
      material: registro.material,
      dimensoes: registro.dimensoes,
      peso: Number(registro.peso),
      certificado: registro.certificado,
      informacoesOrigem: registro.informacoesOrigem,
      prazoProducaoDias: registro.prazoProducaoDias,
      capacidadeProducao: registro.capacidadeProducao,
    }).toEqual(campos);
  });
});
