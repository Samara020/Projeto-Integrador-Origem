// Validação integrada em runtime real (backend + Postgres + worker-pedidos):
// 1. Funcionamento do cache HTTP (X-Cache: MISS -> HIT) e invalidação imediata após mutações.
// 2. Envio, consumo e processamento assíncrono de eventos pós-pedido (fila_evento_pedido -> notificacao_pedido).
import { criarProdutoAprovado, get, post, put, registrarELogar } from "./cliente";

type DetalheProduto = {
  id: string;
  nome: string;
  preco: number;
  estoque: number;
  disponibilidade: string;
};

type NotificacaoPedido = {
  id: string;
  eventoId: string;
  pedidoId: string;
  destinatarioTipo: "COMPRADOR" | "ARTESAO";
  status: string;
};

async function aguardarNotificacoes(
  token: string,
  pedidoId: string,
  timeoutMs = 10_000,
): Promise<NotificacaoPedido[]> {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    const res = await get<{ notificacoes: NotificacaoPedido[] }>(
      `/pedidos/${encodeURIComponent(pedidoId)}/notificacoes`,
      { token },
    );
    if (res.status === 200 && Array.isArray(res.corpo?.notificacoes) && res.corpo.notificacoes.length > 0) {
      return res.corpo.notificacoes;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return [];
}

describe("Integração full stack · cache HTTP e processamento assíncrono de pedidos", () => {
  test("cacheia detalhe público e metadados (MISS -> HIT) e invalida imediatamente após alterar preço e estoque", async () => {
    const artesao = await registrarELogar("ARTESAO");
    const admin = await registrarELogar("ADMINISTRADOR");
    const produto = await criarProdutoAprovado(artesao.token, admin.token, {
      preco: 150,
      estoque: 4,
    });

    // 1. Primeira leitura vai ao banco (MISS); segunda vem do cache (HIT).
    const r1 = await get<DetalheProduto>(`/produtos/${encodeURIComponent(produto.id)}`);
    expect(r1.status).toBe(200);
    expect(r1.corpo.preco).toBe(150);
    expect(r1.corpo.estoque).toBe(4);
    expect(r1.corpo.disponibilidade).toBe("DISPONIVEL");
    expect(r1.cabecalhos.get("x-cache")).toBe("MISS");

    const r2 = await get<DetalheProduto>(`/produtos/${encodeURIComponent(produto.id)}`);
    expect(r2.status).toBe(200);
    expect(r2.corpo.preco).toBe(150);
    expect(r2.cabecalhos.get("x-cache")).toBe("HIT");

    // 2. Alteração de preço pelo artesão invalida o cache imediatamente (sem dado obsoleto).
    const atualizacao = await put(
      `/produtos/${encodeURIComponent(produto.id)}`,
      { preco: 195 },
      { token: artesao.token },
    );
    expect(atualizacao.status).toBe(200);

    const r3 = await get<DetalheProduto>(`/produtos/${encodeURIComponent(produto.id)}`);
    expect(r3.status).toBe(200);
    expect(r3.corpo.preco).toBe(195);
    expect(r3.cabecalhos.get("x-cache")).toBe("MISS");

    const r4 = await get<DetalheProduto>(`/produtos/${encodeURIComponent(produto.id)}`);
    expect(r4.status).toBe(200);
    expect(r4.corpo.preco).toBe(195);
    expect(r4.cabecalhos.get("x-cache")).toBe("HIT");

    // 3. Zerar estoque invalida o cache e reflete disponibilidade = VENDIDO imediatamente.
    const zeraEstoque = await put(
      `/artesao/pecas/${encodeURIComponent(produto.id)}/estoque`,
      { estoque: 0 },
      { token: artesao.token },
    );
    expect(zeraEstoque.status).toBe(200);

    const r5 = await get<DetalheProduto>(`/produtos/${encodeURIComponent(produto.id)}`);
    expect(r5.status).toBe(200);
    expect(r5.corpo.estoque).toBe(0);
    expect(r5.corpo.disponibilidade).toBe("VENDIDO");
    expect(r5.cabecalhos.get("x-cache")).toBe("MISS");

    // 4. Metadados do catálogo também servem HIT após aquecimento.
    await get("/categorias");
    const catHit = await get("/categorias");
    expect(catHit.status).toBe(200);
    expect(catHit.cabecalhos.get("x-cache")).toBe("HIT");

    await get("/indicadores");
    const indHit = await get("/indicadores");
    expect(indHit.status).toBe(200);
    expect(indHit.cabecalhos.get("x-cache")).toBe("HIT");
  });

  test("checkout invalida cache de estoque e worker assíncrono consome pedido.criado gerando notificações isoladas por posse", async () => {
    const artesao = await registrarELogar("ARTESAO");
    const admin = await registrarELogar("ADMINISTRADOR");
    const comprador = await registrarELogar("COMPRADOR");
    const terceiro = await registrarELogar("COMPRADOR");

    const produto = await criarProdutoAprovado(artesao.token, admin.token, {
      preco: 130,
      estoque: 3,
    });

    // Aquece cache do detalhe com estoque = 3.
    await get(`/produtos/${encodeURIComponent(produto.id)}`);
    const detalheEmCache = await get<DetalheProduto>(`/produtos/${encodeURIComponent(produto.id)}`);
    expect(detalheEmCache.cabecalhos.get("x-cache")).toBe("HIT");
    expect(detalheEmCache.corpo.estoque).toBe(3);

    // Adiciona 1 unidade no carrinho e finaliza checkout.
    const add = await post(
      "/carrinho/itens",
      { produtoId: produto.id, quantidade: 1 },
      { token: comprador.token },
    );
    expect([200, 201]).toContain(add.status);

    const checkout = await post<{ pedidoId: string; status: string }>(
      "/pedidos/checkout",
      {
        enderecoEntrega: {
          cep: "50010-000",
          rua: "Rua do Bom Jesus",
          numero: "120",
          bairro: "Recife Antigo",
          cidade: "Recife",
        },
      },
      { token: comprador.token },
    );
    expect(checkout.status).toBe(201);
    const pedidoId = String(checkout.corpo.pedidoId);

    // Checkout deve ter invalidado o cache: nova leitura já exibe estoque = 2 (MISS).
    const detalhePosCheckout = await get<DetalheProduto>(`/produtos/${encodeURIComponent(produto.id)}`);
    expect(detalhePosCheckout.status).toBe(200);
    expect(detalhePosCheckout.corpo.estoque).toBe(2);
    expect(detalhePosCheckout.cabecalhos.get("x-cache")).toBe("MISS");

    // Worker assíncrono (worker-pedidos) consome fila_evento_pedido e persiste notificações para comprador e artesão.
    const notificacoesComprador = await aguardarNotificacoes(comprador.token, pedidoId);
    expect(notificacoesComprador.length).toBeGreaterThanOrEqual(1);
    expect(notificacoesComprador[0].destinatarioTipo).toBe("COMPRADOR");
    expect(String(notificacoesComprador[0].pedidoId)).toBe(pedidoId);

    const notificacoesArtesao = await aguardarNotificacoes(artesao.token, pedidoId);
    expect(notificacoesArtesao.length).toBeGreaterThanOrEqual(1);
    expect(notificacoesArtesao[0].destinatarioTipo).toBe("ARTESAO");

    // Terceiro não participante do pedido recebe 403.
    const acessoNegado = await get(
      `/pedidos/${encodeURIComponent(pedidoId)}/notificacoes`,
      { token: terceiro.token },
    );
    expect(acessoNegado.status).toBe(403);
  }, 20_000);
});
