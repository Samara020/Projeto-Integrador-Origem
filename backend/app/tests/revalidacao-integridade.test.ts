import prisma from "../src/lib/prisma";
import {
  criarUsuarioArtesao,
  criarUsuarioComprador,
  criarCategoria,
  criarLoja,
  criarProduto,
  criarEndereco,
  criarPedido,
  limparBanco,
} from "./helpers";

describe("Revalidacao das regras de integridade do PostgreSQL", () => {
  beforeEach(limparBanco);
  afterAll(limparBanco);

  async function prepararProduto() {
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);
    const categoria = await criarCategoria();

    return criarProduto(categoria.id, loja.id);
  }

  async function prepararPedido() {
    const produto = await prepararProduto();
    const comprador = await criarUsuarioComprador();
    const endereco = await criarEndereco();

    return criarPedido(comprador.id, endereco.id, produto.id);
  }

  test("UNIQUE rejeita email duplicado", async () => {
    const usuario = await criarUsuarioComprador();

    await expect(
      prisma.usuario.create({
        data: {
          nome: "Usuario duplicado",
          email: usuario.email,
          senha: "senha123",
          usuarioTipo: "COMPRADOR",
        },
      })
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("FOREIGN KEY rejeita referencia inexistente", async () => {
    await expect(
      prisma.loja.create({
        data: {
          nome: "Loja invalida",
          usuarioId: -1,
        },
      })
    ).rejects.toMatchObject({ code: "P2003" });
  });

  test("NOT NULL rejeita campo obrigatorio nulo", async () => {
    const usuario = await criarUsuarioComprador();

    await expect(
      prisma.$executeRaw`
        UPDATE usuario SET nome = NULL
        WHERE id_usuario = ${usuario.id}
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "23502" },
    });
  });

  test("CHECK rejeita preco negativo", async () => {
    const produto = await prepararProduto();

    await expect(
      prisma.$executeRaw`
        UPDATE produto SET preco = -1
        WHERE id_produto = ${produto.id}
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "23514" },
    });
  });

  test("CHECK rejeita estoque negativo", async () => {
    const produto = await prepararProduto();

    await expect(
      prisma.$executeRaw`
        UPDATE estoque SET quantidade_disponivel = -1
        WHERE fk_produto_id_produto = ${produto.id}
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "23514" },
    });
  });

  test("CHECK rejeita CPF com formato invalido", async () => {
    const endereco = await criarEndereco();

    await expect(
      prisma.$executeRaw`
        UPDATE endereco_de_entrega SET cpf = 'ABCDEFGHIJK'
        WHERE id_endereco = ${endereco.id}
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "23514" },
    });
  });

  test("CHECK rejeita subtotal inconsistente", async () => {
    const pedido = await prepararPedido();

    await expect(
      prisma.$executeRaw`
        UPDATE item_pedido SET subtotal = 1
        WHERE fk_pedido_id_pedidos = ${pedido.id}
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "23514" },
    });
  });

  test("CHECK rejeita quantidade de item igual a zero", async () => {
    const pedido = await prepararPedido();

    await expect(
      prisma.$executeRaw`
        UPDATE item_pedido SET quantidade = 0, subtotal = 0
        WHERE fk_pedido_id_pedidos = ${pedido.id}
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "23514" },
    });
  });

  test("TRIGGER impede estoque superior a um para peca unica", async () => {
    const produto = await prepararProduto();

    await prisma.estoque.update({
      where: { produtoId: produto.id },
      data: { quantidadeDisponivel: 1 },
    });

    await prisma.produto.update({
      where: { id: produto.id },
      data: {
        pecaUnica: true,
        modalidadeProducao: "PECA_UNICA",
      },
    });

    await expect(
      prisma.$executeRaw`
        UPDATE estoque SET quantidade_disponivel = 2
        WHERE fk_produto_id_produto = ${produto.id}
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "P0001" },
    });

    const estoque = await prisma.estoque.findUniqueOrThrow({
      where: { produtoId: produto.id },
    });

    expect(estoque.quantidadeDisponivel).toBe(1);
  });

  test("TRIGGER impede transformar produto com estoque elevado em peca unica", async () => {
    const produto = await prepararProduto();

    await expect(
      prisma.$executeRaw`
        UPDATE produto
        SET peca_unica = TRUE,
            modalidade_producao = 'PECA_UNICA'
        WHERE id_produto = ${produto.id}
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "P0001" },
    });

    const registro = await prisma.produto.findUniqueOrThrow({
      where: { id: produto.id },
    });

    expect(registro.pecaUnica).toBe(false);
    expect(registro.modalidadeProducao).toBe("PRONTA_ENTREGA");
  });

  test("indice UNIQUE rejeita chave de idempotencia duplicada", async () => {
    const pedido = await prepararPedido();

    const dados = {
      pedidoId: pedido.id,
      data: new Date(),
      valor: 100,
      status: "PENDENTE",
      formaPagamento: "PIX",
      chaveIdempotencia: "revalidacao-chave-unica",
    };

    await prisma.pagamento.create({ data: dados });

    await expect(
      prisma.pagamento.create({ data: dados })
    ).rejects.toMatchObject({ code: "P2002" });

    expect(
      await prisma.pagamento.count({
        where: { chaveIdempotencia: dados.chaveIdempotencia },
      })
    ).toBe(1);
  });

  test("indice UNIQUE permite multiplas chaves de idempotencia nulas", async () => {
    const pedido = await prepararPedido();

    const dados = {
      pedidoId: pedido.id,
      data: new Date(),
      valor: 100,
      status: "PENDENTE",
      formaPagamento: "PIX",
      chaveIdempotencia: null,
    };

    await prisma.pagamento.create({ data: dados });
    await prisma.pagamento.create({ data: dados });

    expect(
      await prisma.pagamento.count({
        where: {
          pedidoId: pedido.id,
          chaveIdempotencia: null,
        },
      })
    ).toBe(2);
  });

  test("atualizacao de registro inexistente retorna P2025", async () => {
    await expect(
      prisma.produto.update({
        where: { id: -1 },
        data: { nome: "Produto inexistente" },
      })
    ).rejects.toMatchObject({ code: "P2025" });
  });
});
