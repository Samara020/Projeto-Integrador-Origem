import prisma from "../lib/prisma";
import { Id, toId } from "../lib/ids";

const STATUS_COMPRA_CONFIRMADA = ["PAGO", "EM_PRODUCAO", "PRONTO", "ENVIADO", "ENTREGUE"];

export const avaliacaoRepository = {
  criar(dados: { usuarioId: Id; produtoId: Id; nota: number; comentario?: string | null; status?: string; motivo?: string | null }) {
    return prisma.avaliacao.create({ data: {
      nota: dados.nota, comentario: dados.comentario ?? null, usuarioId: toId(dados.usuarioId),
      produtoId: toId(dados.produtoId), dataAvaliacao: new Date(), status: dados.status ?? "PUBLICADO",
      motivo: dados.motivo ?? null, sinalizadaEm: dados.motivo ? new Date() : null,
    } });
  },
  buscarPedidoDoProduto(usuarioId: Id, produtoId: Id) {
    return prisma.pedido.findFirst({
      where: { usuarioId: toId(usuarioId), status: { in: STATUS_COMPRA_CONFIRMADA }, itens: { some: { produtoId: toId(produtoId) } } },
      orderBy: { id: "desc" },
    });
  },
  async listarUsuariosComCompraVerificada(usuarioIds: Id[], produtoId: Id): Promise<Set<number>> {
    const idsUnicos = Array.from(new Set(usuarioIds.map(toId)));
    if (idsUnicos.length === 0) return new Set<number>();

    const pedidos = await prisma.pedido.findMany({
      where: {
        usuarioId: { in: idsUnicos },
        status: { in: STATUS_COMPRA_CONFIRMADA },
        itens: { some: { produtoId: toId(produtoId) } },
      },
      select: { usuarioId: true },
      distinct: ["usuarioId"],
    });
    return new Set(pedidos.map((p) => p.usuarioId));
  },
  async listarPedidosDosProdutos(usuarioId: Id, produtoIds: Id[]): Promise<Map<number, number>> {
    const idsUnicos = Array.from(new Set(produtoIds.map(toId)));
    const mapa = new Map<number, number>();
    if (idsUnicos.length === 0) return mapa;

    const pedidos = await prisma.pedido.findMany({
      where: {
        usuarioId: toId(usuarioId),
        status: { in: STATUS_COMPRA_CONFIRMADA },
        itens: { some: { produtoId: { in: idsUnicos } } },
      },
      orderBy: { id: "desc" },
      select: {
        id: true,
        itens: {
          where: { produtoId: { in: idsUnicos } },
          select: { produtoId: true },
        },
      },
    });

    for (const pedido of pedidos) {
      for (const item of pedido.itens) {
        if (!mapa.has(item.produtoId)) {
          mapa.set(item.produtoId, pedido.id);
        }
      }
    }
    return mapa;
  },
  buscarPedidoElegivel(pedidoId: Id | undefined, usuarioId: Id, produtoId: Id) {
    return prisma.pedido.findFirst({
      where: {
        id: pedidoId ? toId(pedidoId) : -1,
        usuarioId: toId(usuarioId),
        status: { in: STATUS_COMPRA_CONFIRMADA },
        itens: { some: { produtoId: toId(produtoId) } },
      },
    });
  },
  listarPorProduto(produtoId: Id) {
    return prisma.avaliacao.findMany({
      where: { produtoId: toId(produtoId), status: "PUBLICADO" },
      orderBy: { dataAvaliacao: "desc" },
      include: { usuario: { select: { nome: true } } },
    });
  },
  listarPorLoja(lojaId: Id) {
    return prisma.avaliacao.findMany({
      where: { produto: { lojaId: toId(lojaId) }, status: "PUBLICADO" },
      orderBy: { dataAvaliacao: "desc" },
      select: { id: true, nota: true, comentario: true },
    });
  },
  buscarPorId(id: Id) { return prisma.avaliacao.findUnique({ where: { id: toId(id) } }); },
  moderar(id: Id, status: "PUBLICADO" | "REMOVIDO") {
    return prisma.avaliacao.update({ where: { id: toId(id) }, data: { status, moderadaEm: new Date() } });
  },
  listarParaModeracao(filtros: { status?: string }) {
    return prisma.avaliacao.findMany({
      where: filtros.status ? { status: filtros.status } : { motivo: { not: null } },
      orderBy: { dataAvaliacao: "desc" },
      include: { produto: { select: { id: true, nome: true, imagens: { take: 1 } } }, usuario: { select: { nome: true } } },
    });
  },
  listarPorComprador(usuarioId: Id) {
    return prisma.avaliacao.findMany({ where: { usuarioId: toId(usuarioId) }, orderBy: { dataAvaliacao: "desc" }, include: { produto: { select: { nome: true, imagens: { take: 1 } } } } });
  },
};
