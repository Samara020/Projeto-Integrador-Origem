import {
  CacheMemoria,
  cacheCatalogo,
  chaveDetalheProduto,
  chaveListagemProdutos,
  invalidarCacheCatalogoCompleto,
  invalidarCacheProdutos,
  PREFIXOS_CACHE,
} from "../src/lib/cache";
import { produtoService } from "../src/services/produto.service";
import { catalogoService } from "../src/services/painel.service";
import { pedidoService } from "../src/services/pedido.service";
import { pagamentoService } from "../src/services/pagamento.service";
import { avaliacaoService } from "../src/services/avaliacao.service";
import { carrinhoService } from "../src/services/carrinho.service";
import {
  avaliacaoRepository,
  carrinhoRepository,
  categoriaRepository,
  lojaRepository,
  pagamentoRepository,
  pedidoRepository,
  produtoRepository,
} from "../src/repositories";

jest.mock("../src/repositories/pedido.repository", () => ({
  pedidoRepository: {
    criarCheckout: jest.fn(),
    buscarPorId: jest.fn(),
    buscarDaLoja: jest.fn(),
    atualizarStatus: jest.fn(),
  },
}));

jest.mock("../src/repositories/pagamento.repository", () => ({
  pagamentoRepository: {
    registrarPagamento: jest.fn(),
  },
}));

jest.mock("../src/repositories", () => {
  const { pedidoRepository } = jest.requireMock("../src/repositories/pedido.repository");
  const { pagamentoRepository } = jest.requireMock("../src/repositories/pagamento.repository");
  return {
    produtoRepository: {
      listar: jest.fn(),
      buscarPorId: jest.fn(),
      buscarPublicoPorId: jest.fn(),
      criar: jest.fn(),
      atualizar: jest.fn(),
      atualizarEstoqueEPausa: jest.fn(),
      atualizarValidacao: jest.fn(),
      contarItensPedido: jest.fn(),
      excluirFisicamente: jest.fn(),
      inativarLogicamente: jest.fn(),
      listarTecnicasDistintas: jest.fn(),
      listarRegioesDistintas: jest.fn(),
      catalogoParaRecomendacao: jest.fn(),
    },
    categoriaRepository: {
      listar: jest.fn(),
      buscarOuCriar: jest.fn(),
    },
    lojaRepository: {
      buscarPorUsuarioId: jest.fn(),
      criar: jest.fn(),
      atualizar: jest.fn(),
    },
    carrinhoRepository: {
      buscarPorUsuarioId: jest.fn(),
      criar: jest.fn(),
      adicionarItemComTrava: jest.fn(),
    },
    pedidoRepository,
    pagamentoRepository,
    avaliacaoRepository: {
      listarPorProduto: jest.fn(),
      listarUsuariosComCompraVerificada: jest.fn(),
      listarPorComprador: jest.fn(),
      listarPedidosDosProdutos: jest.fn(),
      buscarPedidoDoProduto: jest.fn(),
      buscarPedidoElegivel: jest.fn(),
      criar: jest.fn(),
      buscarPorId: jest.fn(),
      moderar: jest.fn(),
    },
  };
});

const PRODUTO_BASE = {
  id: 2001,
  nome: "Vaso Cerâmica Raízes",
  preco: 160,
  sku: "ORG-002001",
  statusValidacao: "APROVADA",
  modalidadeProducao: "PRONTA_ENTREGA",
  pecaUnica: false,
  pausado: false,
  seloAtivo: true,
  descricao: "Vaso artesanal",
  tecnica: "Cerâmica",
  origem: "Zona da Mata - PE",
  lojaId: 101,
  categoria: { id: 1001, nome: "Arte e Decoração" },
  loja: { id: 101, nome: "Ateliê Raiz", usuario: { id: 10, nome: "Mestre João" } },
  estoque: { quantidadeDisponivel: 5 },
  imagens: [{ url: "/produtos/vaso.jpg" }],
  material: "Barro",
  dimensoes: "20x15cm",
  peso: 1.2,
  certificado: null,
  informacoesOrigem: "Tracunhaém, PE",
  prazoProducaoDias: null,
  capacidadeProducao: null,
};

describe("CacheMemoria — TTL, expiração, LRU, clonagem defensiva e invalidação", () => {
  test("respeita o TTL, retorna HIT antes do vencimento e expira exatamente ao vencer", async () => {
    let agora = 1_000_000;
    const cache = new CacheMemoria({ maxEntradas: 10, habilitado: true, relogio: () => agora });
    const carregador = jest
      .fn()
      .mockResolvedValueOnce({ versao: 1 })
      .mockResolvedValueOnce({ versao: 2 });

    const r1 = await cache.obterOuCarregar("chave:teste", 5_000, carregador);
    expect(r1).toEqual({ valor: { versao: 1 }, status: "MISS" });

    agora += 4_999;
    const r2 = await cache.obterOuCarregar("chave:teste", 5_000, carregador);
    expect(r2).toEqual({ valor: { versao: 1 }, status: "HIT" });
    expect(carregador).toHaveBeenCalledTimes(1);

    // Atingiu exatamente o instante de expiração (5.000 ms).
    agora += 1;
    const r3 = await cache.obterOuCarregar("chave:teste", 5_000, carregador);
    expect(r3).toEqual({ valor: { versao: 2 }, status: "MISS" });
    expect(carregador).toHaveBeenCalledTimes(2);
    expect(cache.metricas().expiracoes).toBe(1);
    expect(cache.metricas().hits).toBe(1);
  });

  test("aplica política LRU ao atingir capacidade máxima de entradas", () => {
    let agora = 10_000;
    const cache = new CacheMemoria({ maxEntradas: 2, habilitado: true, relogio: () => agora });

    cache.definir("k1", "v1", 60_000);
    cache.definir("k2", "v2", 60_000);
    // Acessar k1 torna k2 a chave menos recentemente usada.
    expect(cache.obter("k1")).toBe("v1");

    cache.definir("k3", "v3", 60_000);

    expect(cache.obter("k2")).toBeUndefined();
    expect(cache.obter("k1")).toBe("v1");
    expect(cache.obter("k3")).toBe("v3");
    expect(cache.metricas().despejos).toBe(1);
  });

  test("clona objetos para impedir mutação externa de dados em cache", () => {
    const cache = new CacheMemoria({ habilitado: true });
    const original = { itens: [{ id: 1, preco: 100 }] };

    cache.definir("lista", original, 60_000);
    original.itens[0].preco = 999;

    const lido = cache.obter<{ itens: { id: number; preco: number }[] }>("lista");
    expect(lido?.itens[0].preco).toBe(100);

    lido!.itens[0].preco = 555;
    const lidoNovamente = cache.obter<{ itens: { id: number; preco: number }[] }>("lista");
    expect(lidoNovamente?.itens[0].preco).toBe(100);
  });

  test("invalida chaves por prefixo e ignora cache quando desabilitado (BYPASS)", async () => {
    const cache = new CacheMemoria({ habilitado: true });
    cache.definir("produtos:lista:a", [1], 60_000);
    cache.definir("produtos:lista:b", [2], 60_000);
    cache.definir("catalogo:categorias", ["Cerâmica"], 60_000);

    expect(cache.invalidarPorPrefixo("produtos:lista:")).toBe(2);
    expect(cache.obter("produtos:lista:a")).toBeUndefined();
    expect(cache.obter("catalogo:categorias")).toEqual(["Cerâmica"]);

    cache.definirHabilitado(false);
    const carregador = jest.fn().mockResolvedValue("direto-db");
    const res = await cache.obterOuCarregar("catalogo:categorias", 60_000, carregador);
    expect(res).toEqual({ valor: "direto-db", status: "BYPASS" });
    expect(carregador).toHaveBeenCalledTimes(1);
  });

  test("gera chave canônica independente da ordem dos filtros", () => {
    const c1 = chaveListagemProdutos({ categoria: "Cerâmica", pagina: 1, limite: 10 });
    const c2 = chaveListagemProdutos({ limite: 10, categoria: "Cerâmica", pagina: 1, termo: undefined });
    expect(c1).toBe(c2);
  });
});

describe("Consistência e invalidação de cache nos serviços do marketplace", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    cacheCatalogo.limpar();
    cacheCatalogo.resetarMetricas();
    cacheCatalogo.definirHabilitado(true);
  });

  test("cacheia listagem e detalhe de produto e invalida imediatamente ao atualizar preço/estoque", async () => {
    (produtoRepository.listar as jest.Mock).mockResolvedValueOnce([1, [PRODUTO_BASE]]);
    (produtoRepository.buscarPublicoPorId as jest.Mock).mockResolvedValueOnce(PRODUTO_BASE);

    const l1 = await produtoService.listarComCache({ pagina: 1, limite: 10 });
    const l2 = await produtoService.listarComCache({ pagina: 1, limite: 10 });
    expect(l1.cacheStatus).toBe("MISS");
    expect(l2.cacheStatus).toBe("HIT");
    expect(produtoRepository.listar).toHaveBeenCalledTimes(1);

    const d1 = await produtoService.buscarPublicoComCache("2001");
    const d2 = await produtoService.buscarPublicoComCache("2001");
    expect(d1.cacheStatus).toBe("MISS");
    expect(d2.cacheStatus).toBe("HIT");
    expect(d2.dados.estoque).toBe(5);
    expect(produtoRepository.buscarPublicoPorId).toHaveBeenCalledTimes(1);

    // Mutação de estoque pelo artesão deve invalidar listagem e detalhe imediatamente.
    (lojaRepository.buscarPorUsuarioId as jest.Mock).mockResolvedValue({ id: 101 });
    (produtoRepository.buscarPorId as jest.Mock).mockResolvedValue(PRODUTO_BASE);
    (produtoRepository.atualizarEstoqueEPausa as jest.Mock).mockResolvedValue([]);

    await produtoService.atualizarEstoque("2001", { estoque: 0 }, "10");

    const produtoZerado = { ...PRODUTO_BASE, estoque: { quantidadeDisponivel: 0 } };
    (produtoRepository.buscarPublicoPorId as jest.Mock).mockResolvedValueOnce(produtoZerado);
    (produtoRepository.listar as jest.Mock).mockResolvedValueOnce([1, [produtoZerado]]);

    const d3 = await produtoService.buscarPublicoComCache("2001");
    const l3 = await produtoService.listarComCache({ pagina: 1, limite: 10 });

    expect(d3.cacheStatus).toBe("MISS");
    expect(d3.dados.estoque).toBe(0);
    expect(d3.dados.disponibilidade).toBe("VENDIDO");
    expect(l3.cacheStatus).toBe("MISS");
    expect(l3.dados.itens[0].disponibilidade).toBe("VENDIDO");
  });

  test("invalida cache completo de catálogo ao cadastrar produto com nova categoria/técnica", async () => {
    (categoriaRepository.listar as jest.Mock).mockResolvedValueOnce([{ id: 1, nome: "Cerâmica" }]);
    const c1 = await catalogoService.categoriasComCache();
    const c2 = await catalogoService.categoriasComCache();
    expect(c1.cacheStatus).toBe("MISS");
    expect(c2.cacheStatus).toBe("HIT");
    expect(categoriaRepository.listar).toHaveBeenCalledTimes(1);

    (lojaRepository.buscarPorUsuarioId as jest.Mock).mockResolvedValue({ id: 101 });
    (categoriaRepository.buscarOuCriar as jest.Mock).mockResolvedValue({ id: 2, nome: "Renda" });
    (produtoRepository.criar as jest.Mock).mockResolvedValue({
      id: 3001,
      sku: "ORG-003001",
      statusValidacao: "PENDENTE",
    });

    await produtoService.criar(
      {
        nome: "Toalha Renascença",
        categoria: "Renda",
        tecnica: "Renda Renascença",
        origem: "Pesqueira - PE",
        preco: 250,
        modalidadeProducao: "PRONTA_ENTREGA",
        estoque: 3,
        imagens: [],
      },
      "10"
    );

    (categoriaRepository.listar as jest.Mock).mockResolvedValueOnce([
      { id: 1, nome: "Cerâmica" },
      { id: 2, nome: "Renda" },
    ]);
    const c3 = await catalogoService.categoriasComCache();
    expect(c3.cacheStatus).toBe("MISS");
    expect(c3.dados).toHaveLength(2);
  });

  test("checkout e pagamento com liberação de reserva invalidam cache e nunca dependem de dados em cache", async () => {
    // Popula cache público do produto com estoque = 5.
    (produtoRepository.buscarPublicoPorId as jest.Mock).mockResolvedValueOnce(PRODUTO_BASE);
    await produtoService.buscarPublicoComCache("2001");
    expect(cacheCatalogo.obter(chaveDetalheProduto("2001"))).toBeDefined();

    // Fluxo crítico 1: adicionar ao carrinho sempre consulta/trava direto no PostgreSQL.
    (carrinhoRepository.buscarPorUsuarioId as jest.Mock).mockResolvedValue({ id: 50, itens: [] });
    (carrinhoRepository.adicionarItemComTrava as jest.Mock).mockResolvedValue(undefined);
    await carrinhoService.adicionar("10", { produtoId: "2001", quantidade: 2 });
    expect(carrinhoRepository.adicionarItemComTrava).toHaveBeenCalledWith(10, 2001, 2);

    // Fluxo crítico 2: checkout sempre valida/baixa estoque no PostgreSQL e invalida o cache.
    (carrinhoRepository.buscarPorUsuarioId as jest.Mock).mockResolvedValue({
      id: 50,
      itens: [{ produtoId: 2001, quantidade: 2, precoUnitario: 160 }],
    });
    (pedidoRepository.criarCheckout as jest.Mock).mockResolvedValue({
      id: 900,
      status: "AGUARDANDO_PAGAMENTO",
      valorFrete: 20,
      itens: [{ subtotal: 320 }],
    });

    await pedidoService.checkout("10", {
      enderecoEntrega: { cep: "50000-000", rua: "Rua A", numero: "10" },
    });

    expect(pedidoRepository.criarCheckout).toHaveBeenCalledTimes(1);
    expect(cacheCatalogo.obter(chaveDetalheProduto("2001"))).toBeUndefined();

    // Re-popula cache e simula pagamento recusado com liberação de estoque reservado.
    cacheCatalogo.definir(chaveDetalheProduto("2001"), { id: 2001, estoque: 3 }, 60_000);
    (pedidoRepository.buscarPorId as jest.Mock).mockResolvedValue({
      id: 900,
      usuarioId: 10,
      status: "AGUARDANDO_PAGAMENTO",
      valorFrete: 20,
      itens: [{ subtotal: 320 }],
    });
    (pagamentoRepository.registrarPagamento as jest.Mock).mockResolvedValue({
      pagamento: { id: 77, status: "RECUSADO", valor: 340, data: new Date(), motivo: "Recusado" },
      statusPedido: "CANCELADO",
      idempotente: false,
      reservaLiberada: true,
    });

    await pagamentoService.processar("10", {
      pedidoId: "900",
      metodoPagamento: "CARTAO",
      tokenCartao: "tok_recusado_123",
    });

    expect(cacheCatalogo.obter(chaveDetalheProduto("2001"))).toBeUndefined();
  });

  test("otimização de consultas: avaliacaoService elimina N+1 em listarPorProduto e listarPorComprador", async () => {
    const avaliacoes = [
      { id: 1, usuarioId: 10, produtoId: 2001, nota: 5, comentario: "Ótimo", dataAvaliacao: new Date(), usuario: { nome: "Ana" }, produto: { nome: "Vaso", imagens: [] } },
      { id: 2, usuarioId: 11, produtoId: 2001, nota: 4, comentario: "Bom", dataAvaliacao: new Date(), usuario: { nome: "Bruno" }, produto: { nome: "Vaso", imagens: [] } },
      { id: 3, usuarioId: 12, produtoId: 2001, nota: 5, comentario: "Lindo", dataAvaliacao: new Date(), usuario: { nome: "Carla" }, produto: { nome: "Vaso", imagens: [] } },
    ];

    (avaliacaoRepository.listarPorProduto as jest.Mock).mockResolvedValue(avaliacoes);
    (avaliacaoRepository.listarUsuariosComCompraVerificada as jest.Mock).mockResolvedValue(
      new Set([10, 12])
    );

    const resProduto = await avaliacaoService.listarPorProduto("2001");
    expect(avaliacaoRepository.listarUsuariosComCompraVerificada).toHaveBeenCalledTimes(1);
    expect(avaliacaoRepository.buscarPedidoDoProduto).not.toHaveBeenCalled();
    expect(resProduto.itens.map((i) => i.compraVerificada)).toEqual([true, false, true]);

    (avaliacaoRepository.listarPorComprador as jest.Mock).mockResolvedValue([
      { ...avaliacoes[0], produtoId: 2001 },
      { ...avaliacoes[1], usuarioId: 10, produtoId: 2002 },
    ]);
    (avaliacaoRepository.listarPedidosDosProdutos as jest.Mock).mockResolvedValue(
      new Map([[2001, 501], [2002, 502]])
    );

    const resComprador = await avaliacaoService.listarPorComprador("10");
    expect(avaliacaoRepository.listarPedidosDosProdutos).toHaveBeenCalledTimes(1);
    expect(avaliacaoRepository.buscarPedidoDoProduto).not.toHaveBeenCalled();
    expect(resComprador.map((i) => i.pedidoId)).toEqual([501, 502]);
  });

  test("helpers de invalidação limpam metadados e recomendações de forma consistente", () => {
    cacheCatalogo.definir(PREFIXOS_CACHE.CATALOGO_CATEGORIAS, ["A"], 60_000);
    cacheCatalogo.definir(PREFIXOS_CACHE.CATALOGO_TECNICAS, ["B"], 60_000);
    cacheCatalogo.definir(PREFIXOS_CACHE.CATALOGO_INDICADORES, { totalProdutos: 10 }, 60_000);
    cacheCatalogo.definir(`${PREFIXOS_CACHE.PRODUTOS_RECOMENDACAO}catalogo`, [], 60_000);

    invalidarCacheProdutos(2001);
    expect(cacheCatalogo.obter(PREFIXOS_CACHE.CATALOGO_TECNICAS)).toBeUndefined();
    expect(cacheCatalogo.obter(PREFIXOS_CACHE.CATALOGO_INDICADORES)).toBeUndefined();
    expect(cacheCatalogo.obter(`${PREFIXOS_CACHE.PRODUTOS_RECOMENDACAO}catalogo`)).toBeUndefined();
    // Categorias permanecem até invalidação completa.
    expect(cacheCatalogo.obter(PREFIXOS_CACHE.CATALOGO_CATEGORIAS)).toEqual(["A"]);

    invalidarCacheCatalogoCompleto();
    expect(cacheCatalogo.obter(PREFIXOS_CACHE.CATALOGO_CATEGORIAS)).toBeUndefined();
  });
});
