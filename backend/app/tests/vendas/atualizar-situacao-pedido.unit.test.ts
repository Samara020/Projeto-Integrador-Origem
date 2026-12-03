import { AtualizarSituacaoPedido } from "../../src/vendas/negocio/aplicacao/atualizar-situacao-pedido";
import {
  CodigoRastreioObrigatorio,
  PedidoDeVariasLojas,
  PedidoNaoEncontrado,
} from "../../src/vendas/negocio/dominio";
import { LojasEmMemoria, PedidoRepositoryEmMemoria, umPedido } from "./fabrica";

function montar(pedido = umPedido({ id: "1042", situacao: "PRONTO", lojas: ["7"] })) {
  const repositorio = new PedidoRepositoryEmMemoria();
  repositorio.adicionar(pedido);
  const aoCancelar = jest.fn();
  const casoDeUso = new AtualizarSituacaoPedido(
    repositorio,
    new LojasEmMemoria({ socorro: "7", outra: "8" }),
    aoCancelar
  );
  return { repositorio, casoDeUso, aoCancelar, pedido };
}

describe("Vendas · caso de uso AtualizarSituacaoPedido (HU-14)", () => {
  test("TC07 · marca como Enviado com rastreio e salva pelo repositório", async () => {
    const { casoDeUso, repositorio } = montar();
    const resultado = await casoDeUso.executar({
      usuarioId: "socorro",
      pedidoId: "1042",
      situacao: "ENVIADO",
      codigoRastreio: "BR123456789",
    });
    expect(resultado).toEqual({ id: "1042", statusProducao: "ENVIADO", codigoRastreio: "BR123456789" });
    expect(repositorio.salvos).toHaveLength(1);
  });

  test("TC07 · sem rastreio não salva nada", async () => {
    const { casoDeUso, repositorio } = montar();
    await expect(
      casoDeUso.executar({ usuarioId: "socorro", pedidoId: "1042", situacao: "ENVIADO" })
    ).rejects.toThrow(CodigoRastreioObrigatorio);
    expect(repositorio.salvos).toHaveLength(0);
  });

  test("usuário sem loja ou de outra loja recebe PedidoNaoEncontrado", async () => {
    const { casoDeUso } = montar();
    await expect(
      casoDeUso.executar({ usuarioId: "comprador", pedidoId: "1042", situacao: "PRONTO" })
    ).rejects.toThrow(PedidoNaoEncontrado);
    await expect(
      casoDeUso.executar({ usuarioId: "outra", pedidoId: "1042", situacao: "PRONTO" })
    ).rejects.toThrow(PedidoNaoEncontrado);
  });

  test("pedido multiloja é barrado", async () => {
    const { casoDeUso } = montar(umPedido({ id: "1042", lojas: ["7", "8"] }));
    await expect(
      casoDeUso.executar({ usuarioId: "socorro", pedidoId: "1042", situacao: "CANCELADO" })
    ).rejects.toThrow(PedidoDeVariasLojas);
  });

  test("cancelar avisa o catálogo (invalidação do cache de peças)", async () => {
    const { casoDeUso, aoCancelar } = montar();
    await casoDeUso.executar({ usuarioId: "socorro", pedidoId: "1042", situacao: "CANCELADO" });
    expect(aoCancelar).toHaveBeenCalledTimes(1);
  });
});
