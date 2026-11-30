import prisma from "../src/lib/prisma";
import {
  criarUsuarioArtesao,
  criarUsuarioComprador,
  criarCategoria,
  criarLoja,
  criarProduto,
  criarEndereco,
  criarPedido,
  criarCarrinhoComItem,
  limparBanco,
} from "./helpers";

describe("Relacionamentos e regras complementares de integridade", () => {
  beforeEach(limparBanco);
  afterAll(limparBanco);

  async function prepararProduto(estoque = 10) {
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);
    const categoria = await criarCategoria();

    return criarProduto(categoria.id, loja.id, { estoque });
  }

  async function prepararPedido() {
    const produto = await prepararProduto();
    const comprador = await criarUsuarioComprador();
    const endereco = await criarEndereco();

    return criarPedido(comprador.id, endereco.id, produto.id);
  }

  async function prepararCarrinho() {
    const produto = await prepararProduto();
    const comprador = await criarUsuarioComprador();

    return criarCarrinhoComItem(comprador.id, produto.id);
  }

  async function prepararPersonalizacao() {
    const produto = await prepararProduto();
    const comprador = await criarUsuarioComprador();

    return prisma.personalizacao.create({
      data: {
        usuarioId: comprador.id,
        produtoId: produto.id,
        mensagem: "Personalizacao de teste",
      },
    });
  }

  async function verificarCheck(
    operacao: PromiseLike<unknown>,
    restricao: string
  ) {
    await expect(operacao).rejects.toMatchObject({
      code: "P2010",
      meta: {
        code: "23514",
        message: expect.stringContaining(restricao),
      },
    });
  }

  test("CHECK rejeita tipo de usuario invalido", async () => {
    const usuario = await criarUsuarioComprador();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE usuario SET usuario_tipo = 'INVALIDO'
        WHERE id_usuario = ${usuario.id}
      `,
      "ck_usuario_tipo"
    );
  });

  test("CHECK rejeita modalidade de producao invalida", async () => {
    const produto = await prepararProduto();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE produto SET modalidade_producao = 'INVALIDA'
        WHERE id_produto = ${produto.id}
      `,
      "ck_produto_modalidade"
    );
  });

  test("CHECK rejeita status de validacao invalido", async () => {
    const produto = await prepararProduto();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE produto SET status_validacao = 'INVALIDO'
        WHERE id_produto = ${produto.id}
      `,
      "ck_produto_status_validacao"
    );
  });

  test("CHECK rejeita peso negativo", async () => {
    const produto = await prepararProduto();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE produto SET peso = -1
        WHERE id_produto = ${produto.id}
      `,
      "ck_produto_peso"
    );
  });

  test("CHECK rejeita prazo de producao negativo", async () => {
    const produto = await prepararProduto();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE produto SET prazo_producao_dias = -1
        WHERE id_produto = ${produto.id}
      `,
      "ck_produto_prazo_producao"
    );
  });

  test("CHECK rejeita capacidade de producao negativa", async () => {
    const produto = await prepararProduto();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE produto SET capacidade_producao = -1
        WHERE id_produto = ${produto.id}
      `,
      "ck_produto_capacidade_producao"
    );
  });

  test("CHECK rejeita incoerencia entre modalidade e peca unica", async () => {
    const produto = await prepararProduto(1);

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE produto SET peca_unica = TRUE
        WHERE id_produto = ${produto.id}
      `,
      "ck_produto_coerencia_peca_unica"
    );

    const registro = await prisma.produto.findUniqueOrThrow({
      where: { id: produto.id },
    });

    expect(registro.pecaUnica).toBe(false);
    expect(registro.modalidadeProducao).toBe("PRONTA_ENTREGA");
  });

  test("CHECK rejeita valor de frete negativo", async () => {
    const pedido = await prepararPedido();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE pedido SET valor_frete = -1
        WHERE id_pedidos = ${pedido.id}
      `,
      "ck_pedido_valor_frete"
    );
  });

  test("CHECK rejeita prazo adicional negativo", async () => {
    const personalizacao = await prepararPersonalizacao();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE personalizacao SET prazo_adicional_dias = -1
        WHERE id_personalizacao = ${personalizacao.id}
      `,
      "ck_personalizacao_prazo"
    );
  });

  test("CHECK rejeita preco adicional negativo", async () => {
    const personalizacao = await prepararPersonalizacao();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE personalizacao SET preco_adicional = -1
        WHERE id_personalizacao = ${personalizacao.id}
      `,
      "ck_personalizacao_preco"
    );
  });

  test("CHECK rejeita ponto de reposicao negativo", async () => {
    const produto = await prepararProduto();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE estoque SET ponto_reposicao = -1
        WHERE fk_produto_id_produto = ${produto.id}
      `,
      "ck_estoque_reposicao"
    );
  });

  test("CHECK rejeita preco negativo no item do carrinho", async () => {
    const carrinho = await prepararCarrinho();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE item_carrinho SET preco_unitario = -1
        WHERE fk_carrinho_id_carrinho = ${carrinho.id}
      `,
      "ck_item_carrinho_preco"
    );
  });

  test("CHECK rejeita quantidade zero no item do carrinho", async () => {
    const carrinho = await prepararCarrinho();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE item_carrinho SET quantidade = 0
        WHERE fk_carrinho_id_carrinho = ${carrinho.id}
      `,
      "ck_item_carrinho_quantidade"
    );
  });

  test("CHECK rejeita preco negativo no item do pedido", async () => {
    const pedido = await prepararPedido();

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE item_pedido
        SET preco_unitario = -1,
            subtotal = -quantidade
        WHERE fk_pedido_id_pedidos = ${pedido.id}
      `,
      "ck_item_pedido_preco"
    );
  });

  test("CHECK rejeita valor de pagamento negativo", async () => {
    const pedido = await prepararPedido();

    const pagamento = await prisma.pagamento.create({
      data: {
        pedidoId: pedido.id,
        data: new Date(),
        valor: 100,
        status: "PENDENTE",
        formaPagamento: "PIX",
      },
    });

    await verificarCheck(
      prisma.$executeRaw`
        UPDATE pagamento SET valor = -1
        WHERE id_pagamento = ${pagamento.id}
      `,
      "ck_pagamento_valor"
    );
  });

  test("CHECK rejeita nota de avaliacao fora do intervalo", async () => {
    const produto = await prepararProduto();
    const comprador = await criarUsuarioComprador();

    const avaliacao = await prisma.avaliacao.create({
      data: {
        usuarioId: comprador.id,
        produtoId: produto.id,
        nota: 5,
        dataAvaliacao: new Date(),
      },
    });

    for (const nota of [0, 6]) {
      await verificarCheck(
        prisma.$executeRaw`
          UPDATE avaliacao SET nota = ${nota}::smallint
          WHERE id_avaliacao = ${avaliacao.id}
        `,
        "ck_avaliacao_nota"
      );
    }
  });

  test("ON DELETE NO ACTION impede exclusao de usuario referenciado", async () => {
    const usuario = await criarUsuarioArtesao();
    const loja = await criarLoja(usuario.id);

    await expect(
      prisma.usuario.delete({
        where: { id: usuario.id },
      })
    ).rejects.toMatchObject({ code: "P2003" });

    expect(
      await prisma.usuario.count({
        where: { id: usuario.id },
      })
    ).toBe(1);

    expect(
      await prisma.loja.count({
        where: { id: loja.id, usuarioId: usuario.id },
      })
    ).toBe(1);
  });

  test("ON UPDATE NO ACTION impede alteracao de chave referenciada", async () => {
    const usuario = await criarUsuarioArtesao();
    const loja = await criarLoja(usuario.id);

    await expect(
      prisma.$executeRaw`
        UPDATE usuario SET id_usuario = -1
        WHERE id_usuario = ${usuario.id}
      `
    ).rejects.toMatchObject({
      code: "P2010",
      meta: { code: "23503" },
    });

    expect(
      await prisma.loja.count({
        where: { id: loja.id, usuarioId: usuario.id },
      })
    ).toBe(1);
  });

  test("ON DELETE CASCADE remove mensagens do ticket excluido", async () => {
    const usuario = await criarUsuarioComprador();

    const ticket = await prisma.ticket.create({
      data: {
        usuarioId: usuario.id,
        assunto: "Ticket de teste",
      },
    });

    await prisma.ticketMensagem.create({
      data: {
        ticketId: ticket.id,
        autor: "USUARIO",
        texto: "Mensagem de teste",
      },
    });

    expect(
      await prisma.ticketMensagem.count({
        where: { ticketId: ticket.id },
      })
    ).toBe(1);

    await prisma.ticket.delete({
      where: { id: ticket.id },
    });

    expect(
      await prisma.ticketMensagem.count({
        where: { ticketId: ticket.id },
      })
    ).toBe(0);

    expect(
      await prisma.usuario.count({
        where: { id: usuario.id },
      })
    ).toBe(1);
  });

  test("UNIQUE impede dois carrinhos para o mesmo usuario", async () => {
    const carrinho = await prepararCarrinho();

    await expect(
      prisma.carrinho.create({
        data: {
          usuarioId: carrinho.usuarioId,
          status: "ATIVO",
          dataCriacao: new Date(),
        },
      })
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("UNIQUE impede dois estoques para o mesmo produto", async () => {
    const produto = await prepararProduto();

    await expect(
      prisma.estoque.create({
        data: {
          produtoId: produto.id,
          quantidadeDisponivel: 1,
          pontoReposicao: 0,
        },
      })
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("UNIQUE impede token de recuperacao duplicado", async () => {
    const usuario = await criarUsuarioComprador();

    const dados = {
      usuarioId: usuario.id,
      tokenHash: "a".repeat(64),
      expiraEm: new Date(Date.now() + 3600000),
    };

    await prisma.recuperacaoSenha.create({ data: dados });

    await expect(
      prisma.recuperacaoSenha.create({ data: dados })
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("PRIMARY KEY composta impede item duplicado no carrinho", async () => {
    const carrinho = await prepararCarrinho();

    const item = await prisma.itemCarrinho.findFirstOrThrow({
      where: { carrinhoId: carrinho.id },
    });

    await expect(
      prisma.itemCarrinho.create({
        data: {
          carrinhoId: item.carrinhoId,
          numeroItem: item.numeroItem,
          produtoId: item.produtoId,
          quantidade: item.quantidade,
          precoUnitario: item.precoUnitario,
        },
      })
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("PRIMARY KEY composta impede item duplicado no pedido", async () => {
    const pedido = await prepararPedido();

    const item = await prisma.itemPedido.findFirstOrThrow({
      where: { pedidoId: pedido.id },
    });

    await expect(
      prisma.itemPedido.create({
        data: {
          pedidoId: item.pedidoId,
          numeroItem: item.numeroItem,
          produtoId: item.produtoId,
          quantidade: item.quantidade,
          precoUnitario: item.precoUnitario,
          subtotal: item.subtotal,
        },
      })
    ).rejects.toMatchObject({ code: "P2002" });
  });
});