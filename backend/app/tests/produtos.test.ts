import request from "supertest";
import { criarApp } from "../src/index";
import prisma from "../src/lib/prisma";
import {
  criarCategoria,
  criarLoja,
  criarProduto,
  criarUsuario,
  criarUsuarioArtesao,
  criarUsuarioComprador,
  gerarToken,
  limparBanco,
} from "./helpers";

const app = criarApp();

describe("Produtos - endpoints e persistência", () => {
  beforeEach(limparBanco);
  afterAll(limparBanco);

  test("GET /produtos retorna envelope paginado só com produtos aprovados", async () => {
    const categoria = await criarCategoria();
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);

    await criarProduto(categoria.id, loja.id, { nome: "Vaso Aprovado" });
    const pendente = await criarProduto(categoria.id, loja.id, { nome: "Peça Pendente" });
    await prisma.produto.update({ where: { id: pendente.id }, data: { statusValidacao: "PENDENTE" } });

    const resposta = await request(app).get("/produtos").expect(200);

    expect(resposta.body).toHaveProperty("total");
    expect(resposta.body).toHaveProperty("pagina");
    expect(resposta.body).toHaveProperty("limite");
    expect(resposta.body).toHaveProperty("itens");
    expect(resposta.body.itens.length).toBe(1);
    expect(resposta.body.itens[0].nome).toBe("Vaso Aprovado");
    expect(resposta.body.itens[0]).toHaveProperty("imagemPrincipal");
    expect(resposta.body.itens[0]).toHaveProperty("seloAtivo");
    expect(resposta.body.itens[0]).toHaveProperty("regiao");
    expect(resposta.body.itens[0]).toHaveProperty("disponibilidade");
  });

  test("GET /produtos filtro por termo", async () => {
    const categoria = await criarCategoria();
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);

    await criarProduto(categoria.id, loja.id, { nome: "Vaso Cerâmica Raízes" });
    await criarProduto(categoria.id, loja.id, { nome: "Toalha Bordada" });

    const resposta = await request(app).get("/produtos?termo=vaso").expect(200);

    expect(resposta.body.total).toBe(1);
    expect(resposta.body.itens[0].nome).toBe("Vaso Cerâmica Raízes");
  });

  // Issue #10: o campo de busca promete "peça, técnica, artesão ou cidade" e o termo só
  // era comparado com o nome da peça.
  describe("TC03 · busca do catálogo por peça, técnica, categoria, cidade, loja e artesão", () => {
    async function catalogoDeBusca() {
      const ceramica = await criarCategoria("Cerâmica");
      const literatura = await criarCategoria("Literatura");
      const ana = await criarUsuario("ARTESAO", "Ana Lourenço");
      const joao = await criarUsuario("ARTESAO", "João Batista");
      const lojaDaAna = await criarLoja(ana.id, "Ateliê Barro Vivo");
      const lojaDoJoao = await criarLoja(joao.id, "Folhetos do Agreste");
      const vaso = await criarProduto(ceramica.id, lojaDaAna.id, { nome: "Vaso Raízes", tecnica: "Torno manual" });
      const folheto = await criarProduto(literatura.id, lojaDoJoao.id, { nome: "A Chegada de Lampião", tecnica: "Cordel" });
      await prisma.produto.update({ where: { id: vaso.id }, data: { origem: "Tracunhaém, PE" } });
      await prisma.produto.update({ where: { id: folheto.id }, data: { origem: "Caruaru, PE" } });
      return { vaso, folheto };
    }

    const nomes = async (termo: string) =>
      (await request(app).get(`/produtos?termo=${encodeURIComponent(termo)}`).expect(200)).body.itens.map(
        (item: { nome: string }) => item.nome,
      );

    test.each([
      ["técnica", "cordel", ["A Chegada de Lampião"]],
      ["técnica com mais de uma palavra", "torno manual", ["Vaso Raízes"]],
      ["categoria sem acento", "ceramica", ["Vaso Raízes"]],
      ["cidade sem acento", "tracunhaem", ["Vaso Raízes"]],
      ["cidade", "Caruaru", ["A Chegada de Lampião"]],
      ["nome do artesão", "joao batista", ["A Chegada de Lampião"]],
      ["nome da loja", "barro vivo", ["Vaso Raízes"]],
      ["nome da peça sem acento e em maiúsculas", "LAMPIAO", ["A Chegada de Lampião"]],
      ["palavras de campos diferentes", "vaso tracunhaem", ["Vaso Raízes"]],
    ])("acha a peça pela %s", async (_caso, termo, esperado) => {
      await catalogoDeBusca();

      expect(await nomes(termo)).toEqual(esperado);
    });

    test("termo comum aos dois traz os dois; palavra que não casa em lugar nenhum não traz nada", async () => {
      await catalogoDeBusca();

      expect((await nomes("PE")).sort()).toEqual(["A Chegada de Lampião", "Vaso Raízes"]);
      expect(await nomes("vaso caruaru")).toEqual([]);
      expect(await nomes("porcelana")).toEqual([]);
    });

    test("a busca não procura na descrição nem traz peça esgotada, pendente ou pausada", async () => {
      const { vaso, folheto } = await catalogoDeBusca();
      await prisma.estoque.update({ where: { produtoId: vaso.id }, data: { quantidadeDisponivel: 0 } });
      await prisma.produto.update({ where: { id: folheto.id }, data: { pausado: true } });

      // "bonito" só existe na descrição ("Um vaso bonito").
      expect(await nomes("bonito")).toEqual([]);
      expect(await nomes("ceramica")).toEqual([]);
      expect(await nomes("cordel")).toEqual([]);
    });

    test("o total e a paginação contam só o que casou com o termo", async () => {
      await catalogoDeBusca();

      const resposta = await request(app).get("/produtos?termo=cordel&limite=1&pagina=1").expect(200);

      expect(resposta.body).toMatchObject({ total: 1, pagina: 1, limite: 1 });
      expect(resposta.body.itens).toHaveLength(1);
    });
  });

  test("GET /produtos filtro por categoria", async () => {
    const catCeramica = await criarCategoria("Cerâmica");
    const catBordado = await criarCategoria("Bordado");
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);

    await criarProduto(catCeramica.id, loja.id, { nome: "Vaso" });
    await criarProduto(catBordado.id, loja.id, { nome: "Toalha" });

    const resposta = await request(app).get(`/produtos?categoria=${catCeramica.nome}`).expect(200);

    expect(resposta.body.total).toBe(1);
    expect(resposta.body.itens[0].nome).toBe("Vaso");
  });

  test("GET /produtos/:id retorna detalhe completo", async () => {
    const categoria = await criarCategoria();
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);

    const produto = await criarProduto(categoria.id, loja.id);

    const resposta = await request(app).get(`/produtos/${produto.id}`).expect(200);

    expect(resposta.body.id).toBe(String(produto.id));
    expect(resposta.body.nome).toBe("Vaso de Teste");
    expect(resposta.body.descricao).toBe("Um vaso bonito");
    expect(resposta.body.tecnica).toBe("Cerâmica");
    expect(resposta.body.estoque).toBe(10);
    expect(resposta.body.totalAvaliacoes).toBeDefined();
    expect(resposta.body.imagens).toBeDefined();
    expect(resposta.body.categoria).toHaveProperty("id");
    expect(resposta.body.categoria).toHaveProperty("nome");
    expect(resposta.body.artesao).toHaveProperty("id");
    expect(resposta.body.artesao).toHaveProperty("nome");
    expect(resposta.body.regiao).toHaveProperty("id");
    expect(resposta.body.regiao).toHaveProperty("nome");
  });

  test("GET /produtos/:id inexistente retorna 404", async () => {
    await request(app).get("/produtos/id-que-nao-existe").expect(404);
  });

  test("POST /produtos cria produto e persiste no banco", async () => {
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);
    const categoria = await criarCategoria();
    const token = gerarToken(artesao.id, "ARTESAO");

    const resposta = await request(app)
      .post("/produtos")
      .set("Authorization", `Bearer ${token}`)
      .send({
        nome: "Novo Produto",
        descricao: "Descrição do novo produto",
        categoria: categoria.nome,
        tecnica: "Cerâmica",
        origem: "Agreste",
        preco: 150,
        modalidadeProducao: "PRONTA_ENTREGA",
        estoque: 1,
        imagens: ["https://exemplo.com/foto.jpg"],
        dimensoes: "20 × 15 cm",
        material: "Barro",
      })
      .expect(201);

    expect(resposta.body.id).toBeDefined();
    expect(resposta.body.sku).toBeDefined();
    expect(resposta.body.statusValidacao).toBe("PENDENTE");

    // Verifica persistência no banco
    const persistido = await prisma.produto.findUnique({
      where: { id: Number(resposta.body.id) },
      include: { estoque: true, imagens: true },
    });
    expect(persistido).not.toBeNull();
    expect(persistido!.nome).toBe("Novo Produto");
    expect(persistido!.lojaId).toBe(loja.id);
    expect(persistido!.categoriaId).toBe(categoria.id);
    expect(persistido!.pecaUnica).toBe(false);
    expect(persistido!.estoque!.quantidadeDisponivel).toBe(1);
    expect(persistido!.imagens).toHaveLength(1);
  });

  test("POST /produtos peça única com estoque maior que 1 retorna 400", async () => {
    const artesao = await criarUsuarioArtesao();
    await criarLoja(artesao.id);
    const token = gerarToken(artesao.id, "ARTESAO");

    await request(app)
      .post("/produtos")
      .set("Authorization", `Bearer ${token}`)
      .send({
        nome: "Peça Única",
        categoria: "Cerâmica",
        tecnica: "Cerâmica",
        origem: "Agreste",
        preco: 150,
        modalidadeProducao: "PECA_UNICA",
        estoque: 2,
        imagens: [],
      })
      .expect(400);
  });

  test("PUT /produtos com preço válido e estoque negativo retorna 400 e não altera dados", async () => {
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);
    const categoria = await criarCategoria();
    const token = gerarToken(artesao.id, "ARTESAO");

    // Cria um produto com preço e estoque iniciais
    const produto = await prisma.produto.create({
      data: {
        nome: "Produto Teste Estoque",
        descricao: "Produto para teste de estoque negativo",
        tecnica: "Cerâmica",
        origem: "Agreste",
        preco: 10,
        modalidadeProducao: "PRONTA_ENTREGA",
        pecaUnica: false,
        categoriaId: categoria.id,
        lojaId: loja.id,
        estoque: {
          create: { quantidadeDisponivel: 5, pontoReposicao: 0 },
        },
        sku: "TEST-001",
        peso: 0.5,
        dimensoes: "10 × 10 cm",
        material: "Barro",
        certificado: "cert-test.pdf",
        informacoesOrigem: "Teste de origem",
      },
      include: { estoque: true },
    });

    const precoOriginal = produto.preco;
    const estoqueOriginal = produto.estoque?.quantidadeDisponivel;

    // Tenta atualizar com preço maior mas estoque negativo - deve falhar
    await request(app)
      .put(`/produtos/${produto.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        preco: 99,
        estoque: -1,
      })
      .expect(400);

    // Confirma que preço e estoque permaneceram inalterados no banco
    const atualizado = await prisma.produto.findUnique({
      where: { id: produto.id },
      include: { estoque: true },
    });
    expect(Number(atualizado!.preco)).toBe(Number(precoOriginal));
    expect(atualizado!.estoque!.quantidadeDisponivel).toBe(estoqueOriginal);
    // Confirma que campos ricos e SKU persistem
    expect(atualizado!.sku).toBe("TEST-001");
    expect(Number(atualizado!.peso)).toBe(0.5);
    expect(atualizado!.dimensoes).toBe("10 × 10 cm");
    expect(atualizado!.material).toBe("Barro");
    expect(atualizado!.certificado).toBe("cert-test.pdf");
    expect(atualizado!.informacoesOrigem).toBe("Teste de origem");
  });

  test("Roundtrip API persiste campos ricos e auditoria; peça pendente não é pública", async () => {
    const artesao = await criarUsuarioArtesao();
    const admin = await criarUsuario("ADMINISTRADOR");
    const token = gerarToken(artesao.id, "ARTESAO");

    const resPOST = await request(app)
      .post("/produtos")
      .set("Authorization", `Bearer ${token}`)
      .send({
        nome: "Luminária Mandacaru",
        descricao: "Peça modelada e vazada à mão, inspirada na luz do sertão.",
        categoria: "Casa e decoração",
        tecnica: "Cerâmica manual",
        origem: "Caruaru, Pernambuco",
        preco: 145,
        modalidadeProducao: "SOB_ENCOMENDA",
        estoque: 8,
        imagens: ["https://storage.sistemaorigem.com/img1.jpg"],
        sku: "ORG-LUM-014",
        material: "Barro vermelho, pigmento natural",
        dimensoes: "28 × 18 × 18 cm",
        peso: 1.2,
        prazoProducaoDias: 12,
        capacidadeProducao: 4,
        informacoesOrigem: "Caruaru, Pernambuco · tradição familiar desde 1987",
        certificado: "certificado_luminaria.pdf",
      })
      .expect(201);

    expect(resPOST.body.sku).toBe("ORG-LUM-014");
    expect(resPOST.body.statusValidacao).toBe("PENDENTE");

    // Produto pendente não pode ser consultado pelo endpoint público.
    await request(app).get(`/produtos/${resPOST.body.id}`).expect(404);

    await request(app)
      .put(`/produtos/admin/produtos/${resPOST.body.id}/validacao`)
      .set("Authorization", `Bearer ${gerarToken(admin.id, "ADMINISTRADOR")}`)
      .send({
        status: "APROVADA",
        justificativa: "Origem territorial e processos manuais comprovados.",
      })
      .expect(200);

    // GET público após aprovação devolve os dados persistidos.
    const resGET = await request(app)
      .get(`/produtos/${resPOST.body.id}`)
      .expect(200);

    expect(resGET.body.nome).toBe("Luminária Mandacaru");
    expect(resGET.body.sku).toBe("ORG-LUM-014");
    expect(resGET.body.preco).toBe(145);
    expect(resGET.body.peso).toBe(1.2);
    expect(resGET.body.dimensoes).toBe("28 × 18 × 18 cm");
    expect(resGET.body.material).toBe("Barro vermelho, pigmento natural");
    expect(resGET.body.prazoProducaoDias).toBe(12);
    expect(resGET.body.capacidadeProducao).toBe(4);
    expect(resGET.body.certificado).toBe("certificado_luminaria.pdf");
    expect(resGET.body.informacoesOrigem).toBe("Caruaru, Pernambuco · tradição familiar desde 1987");
    expect(resGET.body.statusValidacao).toBe("APROVADA");

    const fila = await request(app)
      .get("/produtos/admin/produtos/pendentes?status=APROVADA")
      .set("Authorization", `Bearer ${gerarToken(admin.id, "ADMINISTRADOR")}`)
      .expect(200);
    const decisao = fila.body.itens.find((item: { id: string | number }) => String(item.id) === String(resPOST.body.id));
    expect(decisao).toBeDefined();
    expect(decisao.decididoEm).toBeTruthy();
    expect(Number(decisao.decididoPorId)).toBe(admin.id);
  });

  test("POST /produtos sem autenticação retorna 401", async () => {
    await request(app)
      .post("/produtos")
      .send({ nome: "X", categoria: "C", tecnica: "T", origem: "O", preco: 10, modalidadeProducao: "PRONTA_ENTREGA", estoque: 1 })
      .expect(401);
  });

  test("POST /produtos comprador não pode criar (403)", async () => {
    const comprador = await criarUsuarioComprador();
    const token = gerarToken(comprador.id, "COMPRADOR");

    await request(app)
      .post("/produtos")
      .set("Authorization", `Bearer ${token}`)
      .send({ nome: "X", categoria: "C", tecnica: "T", origem: "O", preco: 10, modalidadeProducao: "PRONTA_ENTREGA", estoque: 1 })
      .expect(403);
  });

  test("GET /produtos/recomendacoes retorna lista e cabeçalho de fonte", async () => {
    const resposta = await request(app)
      .get("/produtos/recomendacoes?produtoId=qualquer")
      .expect(200);
    expect(resposta.body).toHaveProperty("recomendados");
    expect(resposta.body).toHaveProperty("produtosRecomendados");
    expect(resposta.headers["x-recomendacao-fonte"]).toBe("baseline");
  });

  test("GET /produtos/recomendacoes aceita ID numérico e recomenda outra peça disponível", async () => {
    const categoria = await criarCategoria();
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);
    const origem = await criarProduto(categoria.id, loja.id, { nome: "Peça consultada" });
    const recomendada = await criarProduto(categoria.id, loja.id, { nome: "Peça disponível" });

    const resposta = await request(app)
      .get(`/produtos/recomendacoes?produtoId=${origem.id}`)
      .expect(200);

    expect(resposta.body.produtosRecomendados).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: String(recomendada.id) })])
    );
  });

  test("GET /produtos/comparar retorna produtos comparados", async () => {
    const categoria = await criarCategoria();
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);

    const p1 = await criarProduto(categoria.id, loja.id, { nome: "Produto A", preco: 100 });
    const p2 = await criarProduto(categoria.id, loja.id, { nome: "Produto B", preco: 200 });

    const resposta = await request(app)
      .get(`/produtos/comparar?ids=${p1.id},${p2.id}`)
      .expect(200);

    expect(resposta.body.produtosComparados).toHaveLength(2);
    expect(resposta.body.produtosComparados[0].tecnica).toBeDefined();
  });

  test("GET /artesao/pecas retorna contagens exclusivas mesmo com filtro aplicado", async () => {
    const categoria = await criarCategoria();
    const artesao = await criarUsuarioArtesao();
    const token = gerarToken(artesao.id, "ARTESAO");
    const loja = await criarLoja(artesao.id);

    // 1 ATIVO (estoque >= 5)
    await criarProduto(categoria.id, loja.id, { nome: "Peça Ativa", estoque: 10 });
    // 1 ESTOQUE_BAIXO (1 a 4)
    await criarProduto(categoria.id, loja.id, { nome: "Peça Baixa", estoque: 3 });
    // 1 ESGOTADO (estoque === 0)
    await criarProduto(categoria.id, loja.id, { nome: "Peça Esgotada", estoque: 0 });
    // 1 INATIVO (pausada)
    const pPausado = await criarProduto(categoria.id, loja.id, { nome: "Peça Pausada", estoque: 8 });

    // Pausar a 4ª peça via endpoint
    await request(app)
      .put(`/artesao/pecas/${pPausado.id}/estoque`)
      .set("Authorization", `Bearer ${token}`)
      .send({ estoque: 8, pausada: true })
      .expect(200);

    // Consultar filtrando apenas por ESTOQUE_BAIXO
    const resposta = await request(app)
      .get("/artesao/pecas?situacao=ESTOQUE_BAIXO")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    expect(resposta.body.total).toBe(1);
    expect(resposta.body.itens[0].nome).toBe("Peça Baixa");
    // As contagens devem refletir o total geral das 4 peças, não apenas o item filtrado
    expect(resposta.body.contagem).toEqual({
      ATIVO: 1,
      INATIVO: 1,
      ESGOTADO: 1,
      ESTOQUE_BAIXO: 1,
    });
  });

  test("PUT /artesao/pecas/:id/estoque atualiza estoque e pausa", async () => {
    const categoria = await criarCategoria();
    const artesao = await criarUsuarioArtesao();
    const token = gerarToken(artesao.id, "ARTESAO");
    const loja = await criarLoja(artesao.id);

    const produto = await criarProduto(categoria.id, loja.id, { nome: "Vaso Barro", estoque: 10 });

    // Ajustar estoque para 3 -> ESTOQUE_BAIXO
    const respAjuste = await request(app)
      .put(`/artesao/pecas/${produto.id}/estoque`)
      .set("Authorization", `Bearer ${token}`)
      .send({ estoque: 3 })
      .expect(200);

    expect(respAjuste.body.estoque).toBe(3);
    expect(respAjuste.body.situacao).toBe("ESTOQUE_BAIXO");

    // Pausar peça -> INATIVO
    const respPausa = await request(app)
      .put(`/artesao/pecas/${produto.id}/estoque`)
      .set("Authorization", `Bearer ${token}`)
      .send({ estoque: 3, pausada: true })
      .expect(200);

    expect(respPausa.body.situacao).toBe("INATIVO");

    // Retomar peça -> ESTOQUE_BAIXO
    const respRetomada = await request(app)
      .put(`/artesao/pecas/${produto.id}/estoque`)
      .set("Authorization", `Bearer ${token}`)
      .send({ estoque: 3, pausada: false })
      .expect(200);

    expect(respRetomada.body.situacao).toBe("ESTOQUE_BAIXO");
  });

  test("DELETE /produtos/:id remove fisicamente quando sem pedido vinculado", async () => {
    const categoria = await criarCategoria();
    const artesao = await criarUsuarioArtesao();
    const token = gerarToken(artesao.id, "ARTESAO");
    const loja = await criarLoja(artesao.id);

    const produto = await criarProduto(categoria.id, loja.id, { nome: "Peça Avulsa", estoque: 2 });

    await request(app)
      .delete(`/produtos/${produto.id}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    // Produto não deve mais existir no banco nem nas listagens
    await request(app).get(`/produtos/${produto.id}`).expect(404);
  });
});

// Dois gatilhos do banco protegem a peça única: um na peça, outro no estoque. Converter a
// peça e mudar o estoque no mesmo PUT respondia 500, porque a peça era gravada antes do
// estoque e o gatilho ainda via as unidades antigas (revisão de 30/11).
describe("PUT /produtos/:id · conversão entre peça única e pronta entrega", () => {
  beforeEach(limparBanco);
  afterAll(limparBanco);

  async function pecaCom(estoque: number, pecaUnica = false) {
    const categoria = await criarCategoria();
    const artesao = await criarUsuarioArtesao();
    const loja = await criarLoja(artesao.id);
    const produto = await criarProduto(categoria.id, loja.id, { nome: "Vaso de Conversão", estoque });
    if (pecaUnica) {
      await prisma.produto.update({ where: { id: produto.id }, data: { pecaUnica: true, modalidadeProducao: "PECA_UNICA" } });
    }
    const atualizar = (corpo: object) =>
      request(app).put(`/produtos/${produto.id}`).set("Authorization", `Bearer ${gerarToken(artesao.id, "ARTESAO")}`).send(corpo);
    const noBanco = async () => {
      const atual = await prisma.produto.findUniqueOrThrow({ where: { id: produto.id }, include: { estoque: true } });
      return { pecaUnica: atual.pecaUnica, modalidade: atual.modalidadeProducao, estoque: atual.estoque!.quantidadeDisponivel, preco: Number(atual.preco) };
    };
    return { atualizar, noBanco };
  }

  test("peça com 10 unidades vira peça única com 1 unidade no mesmo PUT", async () => {
    const { atualizar, noBanco } = await pecaCom(10);

    await atualizar({ modalidadeProducao: "PECA_UNICA", estoque: 1 }).expect(200);

    expect(await noBanco()).toMatchObject({ pecaUnica: true, modalidade: "PECA_UNICA", estoque: 1 });
  });

  test("peça com 10 unidades vira peça única esgotada (0 unidade) no mesmo PUT", async () => {
    const { atualizar, noBanco } = await pecaCom(10);

    await atualizar({ modalidadeProducao: "PECA_UNICA", estoque: 0 }).expect(200);

    expect(await noBanco()).toMatchObject({ pecaUnica: true, modalidade: "PECA_UNICA", estoque: 0 });
  });

  test("peça única vira pronta entrega com 10 unidades no mesmo PUT", async () => {
    const { atualizar, noBanco } = await pecaCom(1, true);

    await atualizar({ modalidadeProducao: "PRONTA_ENTREGA", estoque: 10 }).expect(200);

    expect(await noBanco()).toMatchObject({ pecaUnica: false, modalidade: "PRONTA_ENTREGA", estoque: 10 });
  });

  test("virar peça única sem reduzir o estoque responde 400 e não muda nada", async () => {
    const { atualizar, noBanco } = await pecaCom(10);

    const semEstoque = await atualizar({ modalidadeProducao: "PECA_UNICA", preco: 999 }).expect(400);
    const comEstoqueAlto = await atualizar({ modalidadeProducao: "PECA_UNICA", estoque: 2 }).expect(400);

    expect(semEstoque.body).toEqual({ mensagem: "Peca unica nao pode ter estoque superior a uma unidade." });
    expect(comEstoqueAlto.body).toEqual(semEstoque.body);
    expect(await noBanco()).toMatchObject({ pecaUnica: false, modalidade: "PRONTA_ENTREGA", estoque: 10, preco: 100 });
  });

  test("peça que já é única aceita reenviar a modalidade com o estoque e recusa mais de 1 unidade", async () => {
    const { atualizar, noBanco } = await pecaCom(1, true);

    await atualizar({ modalidadeProducao: "PECA_UNICA", estoque: 1, preco: 150 }).expect(200);
    await atualizar({ estoque: 5 }).expect(400);

    expect(await noBanco()).toMatchObject({ pecaUnica: true, estoque: 1, preco: 150 });
  });
});

