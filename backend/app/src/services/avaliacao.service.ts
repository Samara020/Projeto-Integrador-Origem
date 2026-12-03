import { ErroApp } from "../middleware/error";
import { invalidarCacheProdutos } from "../lib/cache";
import { avaliacaoRepository, produtoRepository } from "../repositories";

export const avaliacaoService = {
  async criar(dados: {
    usuarioId: string;
    produtoId: string;
    pedidoId?: string;
    nota: number;
    comentario?: string | null;
  }) {
    const produto = await produtoRepository.buscarPorId(dados.produtoId);
    if (!produto) throw new ErroApp(404, "Produto nao encontrado.");

    const pedido = await avaliacaoRepository.buscarPedidoElegivel(
      dados.pedidoId,
      dados.usuarioId,
      produto.id
    );
    if (!pedido) throw new ErroApp(403, "Avalie somente peças de uma compra confirmada sua.");
    const suspeita = /https?:\/\/|whatsapp|zap|\bpix\b|telefone/i.test(dados.comentario ?? "");
    const avaliacao = await avaliacaoRepository.criar({ ...dados,
      status: suspeita ? "EM_MODERACAO" : "PUBLICADO", motivo: suspeita ? "LINK_OU_CONTATO" : null,
    });

    invalidarCacheProdutos(produto.id);

    return {
      id: avaliacao.id,
      status: avaliacao.status,
    };
  },

  async listarPorProduto(produtoId: string) {
    const avaliacoes = await avaliacaoRepository.listarPorProduto(produtoId);
    const media =
      avaliacoes.length > 0
        ? avaliacoes.reduce((s: number, a: any) => s + a.nota, 0) / avaliacoes.length
        : 0;

    // Consulta única em lote (elimina o padrão N+1 ao verificar compras confirmadas).
    const compradoresVerificados = await avaliacaoRepository.listarUsuariosComCompraVerificada(
      avaliacoes.map((a: any) => a.usuarioId),
      produtoId
    );

    return {
      media: Math.round(media * 10) / 10,
      total: avaliacoes.length,
      itens: avaliacoes.map((a: any) => ({
        id: a.id,
        produtoId: a.produtoId,
        autor: a.usuario.nome,
        nota: a.nota,
        comentario: a.comentario ?? "",
        criadoEm: a.dataAvaliacao,
        compraVerificada: compradoresVerificados.has(a.usuarioId),
      })),
    };
  },

  async listarPorArtesao(usuarioId: string) {
    const { lojaRepository } = await import("../repositories/loja.repository");
    const loja = await lojaRepository.buscarPorUsuarioId(usuarioId);
    if (!loja) {
      return { mediaNotas: 0, avaliacoes: [] };
    }

    const avaliacoes = await avaliacaoRepository.listarPorLoja(loja.id);
    const media =
      avaliacoes.length > 0
        ? avaliacoes.reduce((s: number, a: any) => s + a.nota, 0) / avaliacoes.length
        : 0;

    return {
      mediaNotas: Math.round(media * 10) / 10,
      avaliacoes: avaliacoes.map((a: any) => ({
        id: a.id,
        nota: a.nota,
        comentario: a.comentario ?? "",
      })),
    };
  },

  async listarParaModeracao(filtros: { status?: string }) {
    const itens = await avaliacaoRepository.listarParaModeracao(filtros);
    return {
      total: itens.length,
      itens: itens.map((a: any) => ({
        id: a.id,
        produto: { id: a.produto.id, nome: a.produto.nome, imagemPrincipal: a.produto.imagens[0]?.url ?? "" },
        autor: a.usuario.nome,
        nota: a.nota,
        comentario: a.comentario ?? "",
        criadoEm: a.dataAvaliacao,
        motivo: a.motivo,
        sinalizadaEm: a.sinalizadaEm,
        status: a.status,
        moderadaEm: a.moderadaEm,
      })),
    };
  },

  async moderar(id: string, acao: "REMOVER" | "MANTER") {
    const avaliacao = await avaliacaoRepository.buscarPorId(id);
    if (!avaliacao) throw new ErroApp(404, "Avaliacao nao encontrada.");

    const status = acao === "REMOVER" ? "REMOVIDO" : "PUBLICADO";
    await avaliacaoRepository.moderar(id, status);
    invalidarCacheProdutos(avaliacao.produtoId);

    return { id: avaliacao.id, status };
  },

  async listarPorComprador(usuarioId: string) {
    const avaliacoes = await avaliacaoRepository.listarPorComprador(usuarioId);
    // Consulta única em lote (elimina o padrão N+1 ao vincular pedidos do comprador).
    const pedidosPorProduto = await avaliacaoRepository.listarPedidosDosProdutos(
      usuarioId,
      avaliacoes.map((a: any) => a.produtoId)
    );

    return avaliacoes.map((a: any) => ({
      id: a.id,
      pedidoId: pedidosPorProduto.get(a.produtoId) ?? null,
      produtoId: a.produtoId,
      nota: a.nota,
      comentario: a.comentario ?? "",
      criadoEm: a.dataAvaliacao,
      nomeProduto: a.produto.nome,
      imagemPrincipal: a.produto.imagens[0]?.url ?? "",
    }));
  },
};
