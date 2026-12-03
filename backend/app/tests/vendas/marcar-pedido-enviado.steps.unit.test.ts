import { defineFeature, loadFeature } from "jest-cucumber";
import { join } from "node:path";
import { AtualizarSituacaoPedido } from "../../src/vendas/negocio/aplicacao/atualizar-situacao-pedido";
import { LojasEmMemoria, PedidoRepositoryEmMemoria, umPedido } from "./fabrica";

// BDD: o cenário Gherkin da Parte 2 (tests/features/marcar-pedido-enviado.feature) executado
// pelo Cucumber (jest-cucumber) contra o caso de uso e o agregado, sem banco.
const funcionalidade = loadFeature(join(__dirname, "..", "features", "marcar-pedido-enviado.feature"));

const SITUACAO: Record<string, string> = {
  Novo: "NOVO",
  Pago: "PAGO",
  "Em produção": "EM_PRODUCAO",
  Pronto: "PRONTO",
  Enviado: "ENVIADO",
  Entregue: "ENTREGUE",
  Cancelado: "CANCELADO",
};

defineFeature(funcionalidade, (cenario) => {
  cenario("Artesã tenta marcar o pedido como enviado sem código de rastreio", ({ given, when, then, and }) => {
    const repositorio = new PedidoRepositoryEmMemoria();
    let artesa = "";
    let mensagem = "";

    given(/^que a artesã "(.*)" tem o pedido (\d+) na situação "(.*)"$/, (nome: string, id: string, situacao: string) => {
      artesa = nome;
      repositorio.adicionar(umPedido({ id, situacao: SITUACAO[situacao], lojas: ["loja-de-" + nome] }));
    });

    when(/^ela marca o pedido (\d+) como "(.*)" sem informar o código de rastreio$/, async (id: string, situacao: string) => {
      const casoDeUso = new AtualizarSituacaoPedido(
        repositorio,
        new LojasEmMemoria({ [artesa]: "loja-de-" + artesa })
      );
      try {
        await casoDeUso.executar({ usuarioId: artesa, pedidoId: id, situacao: SITUACAO[situacao] });
      } catch (erro) {
        mensagem = (erro as Error).message;
      }
    });

    then(/^o pedido (\d+) continua na situação "(.*)"$/, async (id: string, situacao: string) => {
      const pedido = await repositorio.buscarDaLoja(id, "loja-de-" + artesa);
      expect(pedido!.situacao).toBe(SITUACAO[situacao]);
      expect(repositorio.salvos).toHaveLength(0);
    });

    and(/^ela vê a mensagem "(.*)"$/, (esperada: string) => {
      expect(mensagem).toBe(esperada);
    });
  });
});
