import {
  Dinheiro,
  ItemPedido,
  Pedido,
  Quantidade,
} from "../../src/vendas/negocio/dominio";
import { LojaDoUsuario, PedidoRepository } from "../../src/vendas/negocio/aplicacao/portas";

/** Monta um pedido de teste sem banco. */
export function umPedido(opcoes: {
  id?: string;
  situacao?: string;
  lojas?: string[];
  frete?: number;
  codigoRastreio?: string | null;
} = {}): Pedido {
  const lojas = opcoes.lojas ?? ["7"];
  return Pedido.reconstituir({
    id: opcoes.id ?? "1042",
    situacao: opcoes.situacao ?? "PRONTO",
    frete: Dinheiro.deReais(opcoes.frete ?? 18),
    codigoRastreio: opcoes.codigoRastreio ?? null,
    itens: lojas.map(
      (lojaId, i) =>
        new ItemPedido(String(200 + i), lojaId, Quantidade.de(1), Dinheiro.deReais(90))
    ),
  });
}

/** Repositório em memória: implementa a porta do negócio sem Prisma. */
export class PedidoRepositoryEmMemoria implements PedidoRepository {
  readonly salvos: Pedido[] = [];
  constructor(private readonly pedidos: Map<string, Pedido> = new Map()) {}

  adicionar(pedido: Pedido): void {
    this.pedidos.set(pedido.id, pedido);
  }

  async buscarDaLoja(pedidoId: string, lojaId: string): Promise<Pedido | null> {
    const pedido = this.pedidos.get(pedidoId);
    return pedido && pedido.lojas().has(lojaId) ? pedido : null;
  }

  async salvarSituacao(pedido: Pedido): Promise<void> {
    this.salvos.push(pedido);
  }
}

export class LojasEmMemoria implements LojaDoUsuario {
  constructor(private readonly lojaPorUsuario: Record<string, string>) {}
  async lojaIdDoUsuario(usuarioId: string): Promise<string | null> {
    return this.lojaPorUsuario[usuarioId] ?? null;
  }
}
