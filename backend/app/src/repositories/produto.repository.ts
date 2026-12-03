import prisma from "../lib/prisma";
import { Id, toId } from "../lib/ids";

type FiltrosProduto = {
  termo?: string;
  categoria?: string;
  categoriaId?: Id;
  tecnica?: string;
  regiao?: string;
  origem?: string;
  avaliacaoMin?: number;
  disponivel?: boolean;
  destaque?: boolean;
  precoMax?: number;
  pecaUnica?: boolean;
  ordenar?: string;
  pagina: number;
  limite: number;
};

type DadosProdutoNovo = {
  nome: string;
  descricao?: string | null;
  tecnica: string;
  preco: number;
  origem: string;
  modalidadeProducao: string;
  pecaUnica: boolean;
  lojaId: Id;
  categoriaId: Id;
  imagens: string[];
  estoque: number;
  pontoReposicao?: number;
  material?: string | null;
  dimensoes?: string | null;
  peso?: number | null;
  certificado?: string | null;
  informacoesOrigem?: string | null;
  prazoProducaoDias?: number | null;
  capacidadeProducao?: number | null;
  sku?: string | null;
};

type DadosProdutoAtualizacao = Partial<Omit<Pick<
  DadosProdutoNovo,
  | "nome"
  | "descricao"
  | "tecnica"
  | "preco"
  | "origem"
  | "modalidadeProducao"
  | "material"
  | "dimensoes"
  | "certificado"
  | "informacoesOrigem"
  | "prazoProducaoDias"
  | "capacidadeProducao"
  | "sku"
>, "peso" | "sku">> & {
  pecaUnica?: boolean;
  peso?: number;
  sku?: string;
};

type DadosValidacaoProduto = {
  statusValidacao: "APROVADA" | "REPROVADA";
  seloAtivo: boolean;
  justificativa: string | null;
  decididoEm: Date;
  decididoPorId?: number | null;
};

const inclusaoSemAvaliacoes = {
  categoria: true,
  loja: { include: { usuario: { select: { id: true, nome: true } } } },
  estoque: true,
};

const inclusaoPadrao = {
  ...inclusaoSemAvaliacoes,
  avaliacoes: { select: { nota: true, status: true } },
};

const mediaDe = (notas: { nota: number; status?: string }[]): number => {
  const validas = notas.filter((n) => (n.status ?? "PUBLICADO") === "PUBLICADO");
  if (!validas.length) return 0;
  return Math.round((validas.reduce((s, n) => s + n.nota, 0) / validas.length) * 10) / 10;
};

/** Minúsculas e sem acento: "Cerâmica" e "ceramica" passam a casar. */
const semAcento = (texto: unknown): string =>
  String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Busca do catálogo. O campo da tela promete "peça, técnica, artesão ou cidade": o termo é
 * procurado no nome da peça, na técnica, na categoria, na origem, no nome da loja e no nome
 * do artesão, sem diferenciar maiúscula nem acento. Com mais de uma palavra, todas precisam
 * aparecer, em qualquer um desses campos ("vaso caruaru").
 */
export const casaComOTermo = (
  produto: {
    nome?: string | null;
    tecnica?: string | null;
    origem?: string | null;
    categoria?: { nome?: string | null } | null;
    loja?: { nome?: string | null; usuario?: { nome?: string | null } | null } | null;
  },
  termo: string,
): boolean => {
  const palavras = semAcento(termo).split(/\s+/).filter(Boolean);
  if (!palavras.length) return true;
  const onde = semAcento(
    [produto.nome, produto.tecnica, produto.categoria?.nome, produto.origem, produto.loja?.nome, produto.loja?.usuario?.nome].join(" \n "),
  );
  return palavras.every((palavra) => onde.includes(palavra));
};

export const produtoRepository = {
  async listar(filtros: FiltrosProduto): Promise<[number, any[]]> {
    const onde: Record<string, unknown> = {
      excluido: false,
      pausado: false,
      statusValidacao: "APROVADA",
    };

    if (filtros.disponivel) {
      onde.pausado = false;
      onde.estoque = { quantidadeDisponivel: { gt: 0 } };
    }

    if (filtros.termo) {
      // O termo é conferido em memória, logo abaixo (casaComOTermo): o banco não compara
      // sem acento. Busca de produtos não exibe produtos esgotados/vendidos.
      onde.estoque = { quantidadeDisponivel: { gt: 0 } };
    }
    if (filtros.destaque) {
      onde.estoque = { quantidadeDisponivel: { gt: 0 } };
    }
    if (filtros.categoria) {
      if (/^\d+$/.test(String(filtros.categoria))) {
        onde.categoriaId = toId(filtros.categoria);
      } else {
        onde.categoria = { nome: { equals: filtros.categoria, mode: "insensitive" } };
      }
    }
    if (filtros.categoriaId !== undefined) {
      onde.categoriaId = toId(filtros.categoriaId);
    }
    if (filtros.tecnica) {
      onde.tecnica = filtros.tecnica;
    }
    const regiao = filtros.regiao ?? filtros.origem;
    if (regiao) {
      onde.origem = { contains: regiao, mode: "insensitive" };
    }
    if (filtros.precoMax !== undefined) {
      onde.preco = { lte: filtros.precoMax };
    }
    if (filtros.pecaUnica) {
      onde.pecaUnica = true;
    }

    const p = Math.max(filtros.pagina, 1);
    const l = Math.min(Math.max(filtros.limite, 1), 50);
    const inicio = (p - 1) * l;

    const precisaFiltrarEmMemoria =
      Boolean(filtros.termo) ||
      (filtros.avaliacaoMin !== undefined && Number.isFinite(filtros.avaliacaoMin)) ||
      filtros.ordenar === "melhor-avaliacao";

    // Caminho otimizado em SQL: aplica ordenação e paginação direto no PostgreSQL
    // sem carregar o catálogo inteiro nem fazer JOIN desnecessário em avaliacao.
    if (!precisaFiltrarEmMemoria) {
      const orderBy =
        filtros.ordenar === "menor-preco"
          ? [{ preco: "asc" as const }, { id: "desc" as const }]
          : filtros.ordenar === "maior-preco"
            ? [{ preco: "desc" as const }, { id: "desc" as const }]
            : [{ id: "desc" as const }];

      const [total, paginaItens] = await Promise.all([
        prisma.produto.count({ where: onde }),
        prisma.produto.findMany({
          where: onde,
          orderBy,
          skip: inicio,
          take: l,
          include: { ...inclusaoSemAvaliacoes, imagens: { take: 1 } },
        }),
      ]);

      return [total, paginaItens];
    }

    const produtos = await prisma.produto.findMany({
      where: onde,
      include: { ...inclusaoPadrao, imagens: { take: 1 } },
    });

    const termo = filtros.termo;
    let filtrados = (termo ? produtos.filter((produto) => casaComOTermo(produto, termo)) : produtos).map((produto) => ({
      produto,
      media: mediaDe(produto.avaliacoes),
    }));

    if (filtros.avaliacaoMin !== undefined && Number.isFinite(filtros.avaliacaoMin)) {
      const minimo = Math.min(Math.max(filtros.avaliacaoMin, 0), 5);
      filtrados = filtrados.filter((item) => item.media >= minimo);
    }

    if (filtros.ordenar === "menor-preco") {
      filtrados.sort((a, b) => Number(a.produto.preco) - Number(b.produto.preco));
    } else if (filtros.ordenar === "maior-preco") {
      filtrados.sort((a, b) => Number(b.produto.preco) - Number(a.produto.preco));
    } else if (filtros.ordenar === "melhor-avaliacao") {
      filtrados.sort((a, b) => b.media - a.media || b.produto.id - a.produto.id);
    } else {
      filtrados.sort((a, b) => b.produto.id - a.produto.id);
    }

    return [
      filtrados.length,
      filtrados.slice(inicio, inicio + l).map((item) => ({
        ...item.produto,
        avaliacaoMedia: item.media,
      })),
    ];
  },

  buscarPorId(id: Id) {
    return prisma.produto.findFirst({
      where: { id: toId(id), excluido: false },
      include: { ...inclusaoPadrao, imagens: true },
    });
  },

  buscarPublicoPorId(id: Id) {
    return prisma.produto.findFirst({
      where: {
        id: toId(id),
        excluido: false,
        pausado: false,
        statusValidacao: "APROVADA",
      },
      include: { ...inclusaoPadrao, imagens: true },
    });
  },

  criar(dados: DadosProdutoNovo) {
    return prisma.$transaction(async (tx) => {
      const criado = await tx.produto.create({
        data: {
          nome: dados.nome,
          descricao: dados.descricao ?? null,
          tecnica: dados.tecnica,
          preco: dados.preco,
          origem: dados.origem,
          modalidadeProducao: dados.modalidadeProducao,
          pecaUnica: dados.pecaUnica,
          statusValidacao: "PENDENTE",
          seloAtivo: false,
          enviadoEm: new Date(),
          lojaId: toId(dados.lojaId),
          categoriaId: toId(dados.categoriaId),
          material: dados.material ?? null,
          dimensoes: dados.dimensoes ?? null,
          peso: dados.peso ?? 0,
          certificado: dados.certificado ?? null,
          informacoesOrigem: dados.informacoesOrigem ?? null,
          prazoProducaoDias: dados.prazoProducaoDias ?? null,
          capacidadeProducao: dados.capacidadeProducao ?? null,
          sku: dados.sku?.trim() || null,
          imagens: dados.imagens.length
            ? { create: dados.imagens.map((url: string) => ({ url })) }
            : undefined,
          estoque: {
            create: {
              quantidadeDisponivel: dados.estoque,
              pontoReposicao: dados.pontoReposicao ?? 0,
            },
          },
        },
        include: { imagens: true },
      });
      const sku = String(dados.sku?.trim() || `ORG-${String(criado.id).padStart(6, "0")}`);
      if (criado.sku === sku) return criado;
      return tx.produto.update({
        where: { id: criado.id },
        data: { sku },
        include: { imagens: true },
      });
    });
  },

  atualizar(id: Id, dados: DadosProdutoAtualizacao, quantidade?: number) {
    const produtoId = toId(id);
    return prisma.$transaction(async (tx) => {
      const gravarEstoque = async () => {
        if (quantidade === undefined) return;
        await tx.estoque.upsert({
          where: { produtoId },
          update: { quantidadeDisponivel: quantidade },
          create: { produtoId, quantidadeDisponivel: quantidade, pontoReposicao: 0 },
        });
      };
      // Dois gatilhos do banco protegem a peça única (database/sql/02_integrity_rules.sql):
      // um na peça, que recusa peca_unica com mais de 1 unidade em estoque, e outro no
      // estoque, que recusa mais de 1 unidade em peça única. A ordem depende do sentido:
      // ao virar peça única o estoque cai antes, senão o gatilho da peça ainda vê as
      // unidades antigas; nos outros casos a peça muda antes, senão o gatilho do estoque
      // recusa a quantidade nova de uma peça que ainda consta como única.
      const viraPecaUnica = dados.pecaUnica === true;
      if (viraPecaUnica) await gravarEstoque();
      const atualizado = await tx.produto.update({ where: { id: produtoId }, data: dados });
      if (!viraPecaUnica) await gravarEstoque();
      return atualizado;
    });
  },

  atualizarComEstoque(id: Id, dados: DadosProdutoAtualizacao, quantidade?: number) {
    return this.atualizar(id, dados, quantidade);
  },

  /** Inativar = zerar o estoque (o SQL nao tem coluna de situacao). */
  inativar(id: Id) {
    return this.atualizarEstoque(id, 0);
  },

  contarItensPedido(id: Id) {
    return prisma.itemPedido.count({
      where: { produtoId: toId(id) },
    });
  },

  async excluirFisicamente(id: Id) {
    const produtoId = toId(id);
    return prisma.$transaction(async (tx) => {
      await tx.itemCarrinho.deleteMany({ where: { produtoId } });
      await tx.avaliacao.deleteMany({ where: { produtoId } });
      await tx.imagem.deleteMany({ where: { produtoId } });
      await tx.estoque.deleteMany({ where: { produtoId } });
      return tx.produto.delete({ where: { id: produtoId } });
    });
  },

  listarPorLoja(lojaId: Id, filtros: { situacao?: string }) {
    const onde: Record<string, unknown> = {
      lojaId: toId(lojaId),
      excluido: false,
    };
    if (filtros.situacao === "ESTOQUE_BAIXO") {
      onde.estoque = { is: { quantidadeDisponivel: { lt: 5 } } };
    }
    return prisma.produto.findMany({
      where: onde,
      orderBy: { id: "asc" },
      include: { imagens: { take: 1 }, estoque: true },
    });
  },

  atualizarValidacao(
    id: Id,
    dados: DadosValidacaoProduto
  ) {
    return prisma.produto.update({
      where: { id: toId(id) },
      data: {
        statusValidacao: dados.statusValidacao,
        seloAtivo: dados.seloAtivo,
        justificativaValidacao: dados.justificativa,
        decididoEm: dados.decididoEm,
        ...(dados.decididoPorId !== undefined ? { decididoPorId: dados.decididoPorId } : {}),
      },
    });
  },

  atualizarPausa(id: Id, pausado: boolean) {
    return prisma.produto.update({
      where: { id: toId(id) },
      data: { pausado },
    });
  },

  atualizarEstoqueEPausa(id: Id, dados: { estoque?: number; pausado?: boolean }) {
    const produtoId = toId(id);
    const updates: any[] = [];
    if (dados.pausado !== undefined) {
      updates.push(
        prisma.produto.update({
          where: { id: produtoId },
          data: { pausado: dados.pausado },
        })
      );
    }
    if (dados.estoque !== undefined) {
      updates.push(
        prisma.estoque.upsert({
          where: { produtoId },
          update: { quantidadeDisponivel: dados.estoque },
          create: { produtoId, quantidadeDisponivel: dados.estoque, pontoReposicao: 0 },
        })
      );
    }
    if (updates.length === 0) return Promise.resolve([]);
    return prisma.$transaction(updates);
  },

  inativarLogicamente(id: Id) {
    const produtoId = toId(id);
    return prisma.$transaction([
      prisma.produto.update({
        where: { id: produtoId },
        data: { excluido: true, pausado: false },
      }),
      this.atualizarEstoque(produtoId, 0),
    ]);
  },

  atualizarEstoque(id: Id, quantidade: number) {
    const produtoId = toId(id);
    return prisma.estoque.upsert({
      where: { produtoId },
      update: { quantidadeDisponivel: quantidade },
      create: { produtoId, quantidadeDisponivel: quantidade, pontoReposicao: 0 },
    });
  },

  catalogoParaRecomendacao() {
    // Filtra statusValidacao no banco (aproveitando idx_produto_recomendacao_ativo)
    // e omite avaliacoes, que não entram no cálculo de recomendação.
    return prisma.produto.findMany({
      where: { excluido: false, pausado: false, statusValidacao: "APROVADA" },
      orderBy: { id: "asc" },
      include: { ...inclusaoSemAvaliacoes, imagens: { take: 1 } },
    });
  },

  listarTodos(status?: string) {
    return prisma.produto.findMany({
      where: {
        excluido: false,
        ...(status ? { statusValidacao: status } : {}),
      },
      orderBy: { id: "desc" },
      include: {
        loja: { include: { usuario: { select: { id: true, nome: true } } } },
        imagens: { take: 1 },
      },
    });
  },

  comparar(ids: Id[]) {
    return prisma.produto.findMany({
      where: { id: { in: ids.map(toId) } },
      select: { id: true, nome: true, preco: true, tecnica: true },
    });
  },

  listarTecnicasDistintas() {
    return prisma.produto.findMany({
      where: { excluido: false, pausado: false, statusValidacao: "APROVADA" },
      select: { tecnica: true },
      distinct: ["tecnica"],
      orderBy: { tecnica: "asc" },
    });
  },

  listarRegioesDistintas() {
    return prisma.produto.findMany({
      where: { excluido: false, pausado: false, statusValidacao: "APROVADA" },
      select: { origem: true },
      distinct: ["origem"],
      orderBy: { origem: "asc" },
    });
  },
};
