"use client";

import { CheckCircle2, CircleAlert, LayoutDashboard } from "lucide-react";
import Link from "next/link";
import { EstadoErro } from "@/components/ui/EstadoErro";
import { EstadoVazio } from "@/components/ui/EstadoVazio";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { useMetricasAdmin } from "@/hooks/useAdmin";
import { formatarInteiro, formatarMoeda, plural } from "@/lib/formato";
import type { MetricasAdmin } from "@/types";

const cartoes = [
  { titulo: "Volume de vendas", valor: "vendas" },
  { titulo: "Artesãos ativos", valor: "artesaos" },
  { titulo: "Produtos cadastrados", valor: "produtos" },
  { titulo: "Tickets de suporte", valor: "tickets" },
  { titulo: "Validações pendentes", valor: "validacoes" },
] as const;

function Carregando() {
  return (
    <div className="flex flex-col gap-5" aria-label="Carregando painel administrativo" aria-busy="true">
      <Esqueleto className="h-8 w-80 max-w-full" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {cartoes.map((cartao) => <Esqueleto key={cartao.valor} className="h-32" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2"><Esqueleto className="h-60" /><Esqueleto className="h-60" /></div>
    </div>
  );
}

type CadastroAdmin = { id: string; nome: string; papel: string };

function ListaCadastros({
  id,
  titulo,
  itens,
  vazio,
}: {
  id: string;
  titulo: string;
  itens: CadastroAdmin[];
  vazio: string;
}) {
  return (
    <article className="flex flex-col gap-3 rounded-raio border border-borda bg-superficie p-4 shadow-card">
      <h2 id={id} className="font-titulo text-h3 font-bold">{titulo}</h2>
      {itens.length === 0 ? (
        <p className="text-apoio text-tinta-3">{vazio}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-apoio">
            <caption className="sr-only">{titulo} com nome e papel</caption>
            <thead>
              <tr className="border-b border-borda text-left text-legenda uppercase tracking-wide text-tinta-3">
                <th scope="col" className="py-2 pr-4 font-semibold">Nome</th>
                <th scope="col" className="py-2 font-semibold">Papel</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((item) => (
                <tr key={item.id} className="border-b border-borda/60 last:border-0">
                  <td className="py-2 pr-4 text-tinta">{item.nome}</td>
                  <td className="py-2 text-tinta-3">{item.papel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

function painelSemAtividade(dados: MetricasAdmin): boolean {
  const temNumero =
    dados.totalUsuarios > 0 ||
    dados.totalArtesaos > 0 ||
    dados.totalArtesaosAtivos > 0 ||
    dados.totalProdutos > 0 ||
    dados.totalVendas > 0 ||
    dados.volumeTransacionadoGlobal > 0 ||
    dados.ticketsSuporte > 0 ||
    dados.validacoesPendentes > 0 ||
    dados.denunciasPendentes > 0;
  const temLista =
    dados.vendasPorRegiao.length > 0 ||
    dados.categoriasMaisVendidas.length > 0 ||
    dados.usuariosRecentes.length > 0 ||
    dados.atividadesRecentes.length > 0 ||
    (dados.usuariosCadastrados?.length ?? 0) > 0 ||
    (dados.artesaosCadastrados?.length ?? 0) > 0;
  return !temNumero && !temLista;
}

export default function DashboardAdmin() {
  const consulta = useMetricasAdmin();
  const dados = consulta.dados;
  const semDados = dados ? painelSemAtividade(dados) : false;

  return (
    <>
      {consulta.carregando && <Carregando />}
      {consulta.erro && <EstadoErro mensagem={consulta.erro.message} aoTentarDeNovo={consulta.recarregar} />}
      {dados && semDados && (
        <EstadoVazio
          titulo="Ainda não há dados para exibir"
          descricao="Os indicadores aparecerão aqui quando houver atividade no marketplace."
        />
      )}
      {dados && !semDados && (
        <>
          <section id="visao-geral" aria-labelledby="admin-titulo" className="flex flex-col gap-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <h1 id="admin-titulo" className="font-titulo text-h1 font-bold text-tinta">O pulso do marketplace, em um só lugar.</h1>
              <Link href="/painel/admin/monitoramento" className="inline-flex min-h-10 w-fit items-center text-apoio font-semibold text-terracota hover:text-terracota-escura">
                Abrir monitoramento de rede
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
              {cartoes.map((cartao) => {
                const valor =
                  cartao.valor === "vendas"
                    ? formatarMoeda(dados.volumeTransacionadoGlobal)
                    : cartao.valor === "artesaos"
                      ? formatarInteiro(dados.totalArtesaosAtivos)
                      : cartao.valor === "produtos"
                        ? formatarInteiro(dados.totalProdutos)
                        : cartao.valor === "tickets"
                          ? formatarInteiro(dados.ticketsSuporte)
                          : formatarInteiro(dados.validacoesPendentes);
                const variacaoTexto =
                  dados.variacaoVendas !== 0
                    ? ` (${dados.variacaoVendas > 0 ? "+" : ""}${dados.variacaoVendas}%)`
                    : "";
                const detalhe =
                  cartao.valor === "vendas"
                    ? `${plural(dados.totalVendas, "venda realizada", "vendas realizadas")}${variacaoTexto}`
                    : cartao.valor === "artesaos"
                      ? `${formatarInteiro(dados.novosArtesaosNoMes)} novos este mês`
                      : cartao.valor === "produtos"
                        ? `${formatarInteiro(dados.novosProdutos)} novos`
                        : cartao.valor === "tickets"
                          ? `${formatarInteiro(dados.ticketsUrgentes)} urgentes`
                          : null;
                return (
                  <article key={cartao.valor} className="flex min-h-28 flex-col gap-2 rounded-raio border border-borda bg-superficie p-4 shadow-card">
                    <h2 className="text-legenda font-semibold uppercase tracking-wide text-tinta-3">{cartao.titulo}</h2>
                    <p className="font-titulo text-h2 font-bold tabular-nums text-tinta">{valor}</p>
                    {detalhe === null ? (
                      <Link href="/painel/admin/validacoes" className="inline-flex min-h-10 w-fit items-center text-apoio font-semibold text-terracota hover:text-terracota-escura">Ver fila de validação</Link>
                    ) : (
                      <p className={`text-apoio ${cartao.valor === "tickets" ? "text-terracota" : "text-selo"}`}>{detalhe}</p>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <section id="relatorios" aria-label="Relatórios do marketplace" className="grid gap-4 xl:grid-cols-12">
            <article className="flex flex-col gap-4 rounded-raio border border-borda bg-superficie p-4 shadow-card xl:col-span-5">
              <h2 className="font-titulo text-h3 font-bold">Vendas por região</h2>
              {dados.vendasPorRegiao.length === 0 ? (
                <p className="text-apoio text-tinta-3">Nenhuma venda por região registrada até o momento.</p>
              ) : (
                <div className="flex h-40 items-end gap-3 border-b border-borda px-1 sm:gap-5" role="img" aria-label={`Vendas por região: ${dados.vendasPorRegiao.map((r) => `${r.sigla} ${r.percentual}%`).join(", ")}`}>
                  {dados.vendasPorRegiao.map((regiao, indice) => (
                    <div key={regiao.sigla} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                      <div className={`w-full max-w-20 rounded-t-raio ${indice === 3 ? "bg-terracota" : "bg-aviso"}`} style={{ height: `${regiao.percentual * 0.86}%` }} />
                      <span className="text-legenda text-tinta-3">{regiao.sigla}</span>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="flex flex-col gap-4 rounded-raio border border-borda bg-superficie p-4 shadow-card xl:col-span-3">
              <h2 className="font-titulo text-h3 font-bold">Categorias mais vendidas</h2>
              {dados.categoriasMaisVendidas.length === 0 ? (
                <p className="text-apoio text-tinta-3">Sem vendas por categoria registradas.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {dados.categoriasMaisVendidas.map((categoria) => (
                    <li key={categoria.nome} className="flex items-center justify-between gap-3 text-apoio">
                      <span>{categoria.nome}</span><span className="font-bold text-terracota">{categoria.percentual}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            <article id="moderacao" className="flex flex-col gap-3 rounded-raio border border-borda bg-superficie p-4 shadow-card xl:col-span-4">
              <h2 className="font-titulo text-h3 font-bold">Alertas de moderação</h2>
              <div className="flex items-center gap-2 rounded-raio bg-superficie-2 p-3 text-apoio text-tinta-2">
                <CircleAlert className="size-4 shrink-0 text-aviso" aria-hidden="true" />
                {formatarInteiro(dados.denunciasPendentes)} denúncias exigem prioridade
              </div>
              <Link href="/painel/admin/validacoes" className="inline-flex min-h-10 w-fit items-center text-apoio text-tinta-2 underline hover:text-terracota">{formatarInteiro(dados.validacoesPendentes)} validações pendentes, ver fila</Link>
              <Link href="/painel/admin/moderacao" className="inline-flex min-h-10 w-fit items-center gap-2 rounded-raio bg-terracota px-4 text-apoio font-bold text-white hover:bg-terracota-escura">
                Revisar agora <CheckCircle2 className="size-4" aria-hidden="true" />
              </Link>
            </article>
          </section>

          <section aria-label="Cadastros da plataforma" className="grid gap-4 lg:grid-cols-2">
            <ListaCadastros
              id="usuarios-cadastrados"
              titulo={`Usuários cadastrados (${formatarInteiro((dados.usuariosCadastrados ?? []).length)})`}
              itens={dados.usuariosCadastrados ?? []}
              vazio="Nenhum usuário cadastrado."
            />
            <ListaCadastros
              id="artesaos-cadastrados"
              titulo={`Artesãos cadastrados (${formatarInteiro((dados.artesaosCadastrados ?? []).length)})`}
              itens={dados.artesaosCadastrados ?? []}
              vazio="Nenhum artesão cadastrado."
            />
          </section>

          <section aria-labelledby="atividades-titulo" className="rounded-raio border border-borda bg-superficie p-4 shadow-card">
            <h2 id="atividades-titulo" className="mb-2 font-titulo text-h3 font-bold">Atividades recentes</h2>
            {dados.atividadesRecentes.length === 0 ? (
              <p className="text-apoio text-tinta-3">Nenhuma atividade recente registrada.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-apoio text-tinta-3 sm:flex-row sm:flex-wrap sm:gap-x-6">
                {dados.atividadesRecentes.map((atividade) => (
                  <li key={atividade} className="inline-flex items-center gap-2">
                    <LayoutDashboard className="size-4 text-tinta-3" aria-hidden="true" />
                    {atividade}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
