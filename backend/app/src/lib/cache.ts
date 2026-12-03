import {
  CACHE_HABILITADO,
  CACHE_MAX_ENTRADAS,
  CACHE_TTL_META_MS,
  CACHE_TTL_PRODUTOS_MS,
} from "../config";

export type StatusCache = "HIT" | "MISS" | "BYPASS";

type EntradaCache<T> = {
  valor: T;
  expiraEm: number;
};

export type MetricasCache = {
  habilitado: boolean;
  tamanhoAtual: number;
  maxEntradas: number;
  hits: number;
  misses: number;
  expiracoes: number;
  invalidacoes: number;
  despejos: number;
};

export const PREFIXOS_CACHE = {
  PRODUTOS_LISTA: "produtos:lista:",
  PRODUTOS_DETALHE: "produtos:detalhe:",
  PRODUTOS_RECOMENDACAO: "produtos:recomendacao:",
  CATALOGO_CATEGORIAS: "catalogo:categorias",
  CATALOGO_TECNICAS: "catalogo:tecnicas",
  CATALOGO_REGIOES: "catalogo:regioes",
  CATALOGO_INDICADORES: "catalogo:indicadores",
} as const;

function clonarValor<T>(valor: T): T {
  if (valor === null || valor === undefined || typeof valor !== "object") {
    return valor;
  }
  try {
    return structuredClone(valor);
  } catch {
    // Fallback para instâncias com métodos/protótipos não clonáveis (ex.: Prisma Decimal).
    return JSON.parse(JSON.stringify(valor)) as T;
  }
}

/**
 * Cache em memória (in-process) com TTL por chave, despejo LRU por capacidade
 * máxima, clonagem defensiva para evitar mutações acidentais e invalidação por
 * chave ou prefixo.
 *
 * Projetado exclusivamente para leituras frequentes e tolerantes a invalidação
 * por evento (catálogo, metadados e recomendações). Fluxos transacionais
 * críticos (estoque no carrinho/checkout, pagamentos e travas FOR UPDATE)
 * jamais consultam este cache.
 */
export class CacheMemoria {
  private readonly entradas = new Map<string, EntradaCache<unknown>>();
  private readonly relogio: () => number;
  private maxEntradas: number;
  private habilitado: boolean;

  private hits = 0;
  private misses = 0;
  private expiracoes = 0;
  private invalidacoes = 0;
  private despejos = 0;

  constructor(opcoes?: {
    maxEntradas?: number;
    habilitado?: boolean;
    relogio?: () => number;
  }) {
    this.maxEntradas = Math.max(1, opcoes?.maxEntradas ?? CACHE_MAX_ENTRADAS);
    this.habilitado = opcoes?.habilitado ?? CACHE_HABILITADO;
    this.relogio = opcoes?.relogio ?? (() => Date.now());
  }

  estaHabilitado(): boolean {
    return this.habilitado && process.env.CACHE_HABILITADO !== "false";
  }

  definirHabilitado(ativo: boolean): void {
    this.habilitado = ativo;
    if (!ativo) {
      this.entradas.clear();
    }
  }

  obter<T>(chave: string): T | undefined {
    if (!this.estaHabilitado()) return undefined;

    const entrada = this.entradas.get(chave);
    if (!entrada) {
      this.misses += 1;
      return undefined;
    }

    if (this.relogio() >= entrada.expiraEm) {
      this.entradas.delete(chave);
      this.expiracoes += 1;
      this.misses += 1;
      return undefined;
    }

    // Atualiza recência (LRU): move a chave para o final do Map.
    this.entradas.delete(chave);
    this.entradas.set(chave, entrada);
    this.hits += 1;
    return clonarValor(entrada.valor as T);
  }

  definir<T>(chave: string, valor: T, ttlMs: number): void {
    if (!this.estaHabilitado()) return;
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) return;

    if (this.entradas.has(chave)) {
      this.entradas.delete(chave);
    } else if (this.entradas.size >= this.maxEntradas) {
      this.expirarVencidos();
      while (this.entradas.size >= this.maxEntradas) {
        const chaveMaisAntiga = this.entradas.keys().next().value;
        if (chaveMaisAntiga === undefined) break;
        this.entradas.delete(chaveMaisAntiga);
        this.despejos += 1;
      }
    }

    this.entradas.set(chave, {
      valor: clonarValor(valor),
      expiraEm: this.relogio() + ttlMs,
    });
  }

  async obterOuCarregar<T>(
    chave: string,
    ttlMs: number,
    carregador: () => Promise<T>
  ): Promise<{ valor: T; status: StatusCache }> {
    if (!this.estaHabilitado()) {
      const valor = await carregador();
      return { valor, status: "BYPASS" };
    }

    const emCache = this.obter<T>(chave);
    if (emCache !== undefined) {
      return { valor: emCache, status: "HIT" };
    }

    const valor = await carregador();
    if (valor !== undefined) {
      this.definir(chave, valor, ttlMs);
    }
    return { valor, status: "MISS" };
  }

  invalidar(chave: string): boolean {
    const removeu = this.entradas.delete(chave);
    if (removeu) this.invalidacoes += 1;
    return removeu;
  }

  invalidarPorPrefixo(prefixo: string): number {
    let removidas = 0;
    for (const chave of Array.from(this.entradas.keys())) {
      if (chave.startsWith(prefixo)) {
        this.entradas.delete(chave);
        removidas += 1;
      }
    }
    this.invalidacoes += removidas;
    return removidas;
  }

  expirarVencidos(): number {
    const agora = this.relogio();
    let removidas = 0;
    for (const [chave, entrada] of this.entradas.entries()) {
      if (agora >= entrada.expiraEm) {
        this.entradas.delete(chave);
        removidas += 1;
      }
    }
    this.expiracoes += removidas;
    return removidas;
  }

  limpar(): void {
    this.entradas.clear();
  }

  resetarMetricas(): void {
    this.hits = 0;
    this.misses = 0;
    this.expiracoes = 0;
    this.invalidacoes = 0;
    this.despejos = 0;
  }

  metricas(): MetricasCache {
    return {
      habilitado: this.estaHabilitado(),
      tamanhoAtual: this.entradas.size,
      maxEntradas: this.maxEntradas,
      hits: this.hits,
      misses: this.misses,
      expiracoes: this.expiracoes,
      invalidacoes: this.invalidacoes,
      despejos: this.despejos,
    };
  }
}

export const cacheCatalogo = new CacheMemoria();

export const TTL_CACHE = {
  PRODUTOS_MS: CACHE_TTL_PRODUTOS_MS,
  META_MS: CACHE_TTL_META_MS,
} as const;

export function chaveListagemProdutos(filtros: Record<string, unknown>): string {
  const pares = Object.entries(filtros)
    .filter(([, valor]) => valor !== undefined && valor !== "")
    .sort(([a], [b]) => a.localeCompare(b));
  return `${PREFIXOS_CACHE.PRODUTOS_LISTA}${JSON.stringify(pares)}`;
}

export function chaveDetalheProduto(id: string | number): string {
  return `${PREFIXOS_CACHE.PRODUTOS_DETALHE}${String(id).trim()}`;
}

export function invalidarCacheProdutos(produtoId?: string | number): void {
  cacheCatalogo.invalidarPorPrefixo(PREFIXOS_CACHE.PRODUTOS_LISTA);
  cacheCatalogo.invalidarPorPrefixo(PREFIXOS_CACHE.PRODUTOS_RECOMENDACAO);
  cacheCatalogo.invalidar(PREFIXOS_CACHE.CATALOGO_TECNICAS);
  cacheCatalogo.invalidar(PREFIXOS_CACHE.CATALOGO_REGIOES);
  cacheCatalogo.invalidar(PREFIXOS_CACHE.CATALOGO_INDICADORES);

  if (produtoId !== undefined) {
    cacheCatalogo.invalidar(chaveDetalheProduto(produtoId));
  } else {
    cacheCatalogo.invalidarPorPrefixo(PREFIXOS_CACHE.PRODUTOS_DETALHE);
  }
}

export function invalidarCacheCatalogoCompleto(): void {
  invalidarCacheProdutos();
  cacheCatalogo.invalidar(PREFIXOS_CACHE.CATALOGO_CATEGORIAS);
}
