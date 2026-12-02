# Revisão de Code Smell: Componente com responsabilidades demais (Large Component / baixa coesão)

**Responsável:** Allana Gadêlha

**Módulo:** Frontend (Next.js + React + TypeScript)

**Arquivo analisado:** `frontend/src/components/painel/TransporteArtesao.tsx`

**Commit da refatoração:** [`4e25d2985dd8776be3f6db7dc7441623c7aabb8e`](https://github.com/Samara020/Projeto-Integrador-Origem/commit/4e25d2985dd8776be3f6db7dc7441623c7aabb8e) (`separa configurações de envio do rastreio`)

## 1. Code Smell identificado

O Code Smell identificado foi **Componente com responsabilidades demais (Large Component / baixa coesão)**.

Antes da refatoração, o arquivo `TransporteArtesao.tsx` tinha **253 linhas** e concentrava quatro responsabilidades diferentes no mesmo componente:

1. Orquestração do carregamento inicial e do estado de erro da página de transporte.
2. Calculadora de frete com parsing de dimensões (`dimensoes()`), validação de CEP/peso/medidas e exibição da cotação.
3. Gestão de opções de envio (ativar/desativar), prazos por região e orientações de embalagem.
4. Consulta de pedidos enviados (`usePedidosArtesao`), preenchimento de código de rastreio, disparo de notificações (`toaster`) e impressão de etiqueta (`window.print()`).

**Antes** (`frontend/src/components/painel/TransporteArtesao.tsx` com 253 linhas):

```tsx
export default function TransporteArtesao() {
  const { dados, carregando, erro, recarregar } = useConfiguracoesEnvio();
  const { dados: pedidos } = usePedidosArtesao();
  const { alternarOpcaoEnvio, salvando, erro: erroDeAcao } = useAcoesArtesao();
  const { cotacao, calculando, erro: erroCotacao, calcular, limpar } = useCotacaoFrete();

  const [cep, setCep] = useState("");
  const [peso, setPeso] = useState("1,2");
  const [medidas, setMedidas] = useState("30 × 22 × 22");
  const [erros, setErros] = useState<{ cep?: string; peso?: string; medidas?: string }>({});

  const paraSair = (pedidos?.pedidosRecebidos ?? []).find(
    (pedido) => pedido.codigoRastreio && pedido.statusProducao === "ENVIADO",
  );
  const [rastreio, setRastreio] = useState("");

  // ... validação da calculadora de frete + 180 linhas de JSX misturando
  // calculadora, opções de envio, prazos por região, etiqueta de rastreio e embalagem
}
```

### Impactos na qualidade

- **Coesão:** fluxos independentes (configurar envio/calcular frete e imprimir etiqueta de rastreio de pedidos) conviviam no mesmo componente e compartilhavam o mesmo ciclo de renderização.
- **Manutenibilidade:** qualquer ajuste simples no fluxo de rastreio ou na calculadora exigia abrir e navegar por um arquivo extenso cheio de estados e hooks não relacionados.
- **Legibilidade:** a estrutura principal da página ficava escondida no meio de validações de formulário, handlers inline e dezenas de linhas de marcação.
- **Testabilidade:** testar a impressão de etiqueta ou o cálculo de frete isoladamente exigia mockar todos os hooks da página inteira (`useConfiguracoesEnvio`, `usePedidosArtesao`, `useAcoesArtesao` e `useCotacaoFrete`).
- **Extensibilidade:** adicionar novas opções logísticas ou regras de etiqueta tornaria o componente ainda maior e mais propenso a regressões.

## 2. Análise crítica e decisão

A decisão foi **REFATORAR**.

Embora a tela estivesse funcional, o acúmulo de responsabilidades aumentava o custo cognitivo e o risco de efeitos colaterais entre áreas que mudam por motivos distintos (configuração de frete/embalagem versus operação de rastreio de pedido já enviado). A separação manteve o contrato de dados e o comportamento visual idênticos, com baixo risco e ganho imediato de clareza.

### Técnica aplicada: Extract Component (Extrair Componente)

O componente `TransporteArtesao.tsx` foi dividido em três peças com papéis bem definidos:

| Arquivo | Linhas | Responsabilidade |
|---|---|---|
| `frontend/src/components/painel/TransporteArtesao.tsx` | 46 | Composição da página e tratamento dos estados de carregamento (`Esqueleto`) e erro (`EstadoErro`). |
| `frontend/src/components/painel/ConfiguracoesEnvio.tsx` | 178 | Calculadora de frete (`lerDimensoes` e validação), ativação de opções de envio, prazos por região e orientações de embalagem. |
| `frontend/src/components/painel/RastreioEtiqueta.tsx` | 69 | Consulta de pedidos enviados (`usePedidosArtesao`), código de rastreio, notificações (`toaster`) e impressão de etiqueta. |

**Depois** (`frontend/src/components/painel/TransporteArtesao.tsx` reduzido de 253 para 46 linhas):

```tsx
export default function TransporteArtesao() {
  const { dados, carregando, erro, recarregar } = useConfiguracoesEnvio();

  if (carregando) {
    return (
      <div className="flex flex-col gap-8">
        <Esqueleto className="h-12 w-96" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Esqueleto className="h-80" />
          <Esqueleto className="h-80" />
        </div>
      </div>
    );
  }

  if (erro || !dados) {
    return (
      <EstadoErro
        mensagem={erro?.message ?? "Configuração não encontrada."}
        aoTentarDeNovo={recarregar}
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <TituloSecao
        sobretitulo="Cuidado em cada trajeto"
        titulo="Transporte e embalagem"
        descricao="A peça chega inteira ou não chegou. Calcule o frete, escolha como enviar e embale com cuidado."
      />

      <ConfiguracoesEnvio dados={dados} recarregar={recarregar} />
      <RastreioEtiqueta />
    </div>
  );
}
```

## 3. Relação com histórias e requisitos

- **HU-18 (Transporte e embalagem):** validação de peso e dimensões, orientação de embalagem e configuração de envio pelo artesão.
- **HU-14 (Gestão de pedidos pelo artesão):** uso do código de rastreio informado nos pedidos enviados para emissão de etiqueta.
- **RN16 (Endereço e entrega):** apoio ao fluxo de configuração logística do marketplace.

## 4. Validação do comportamento

A refatoração preservou integralmente as regras de validação de CEP, peso e dimensões, as chamadas aos hooks de `usePainelArtesao.ts`, as mensagens de feedback e o comportamento visual da tela `/painel/artesao/envio`.

Validações registradas no repositório após o commit `4e25d29`:

- **ESLint (`npm run lint`):** aprovado sem erros.
- **Build Next.js (`npm run build`):** concluído com sucesso, compilando todas as rotas do frontend.
- **Suíte unitária do frontend (`npm run test:unit`):** 14 suítes e 203/203 testes aprovados (evidências consolidadas em `docs/relatorios/2026-11-21-matriz-card-18.md` e `docs/2026-11-21-retomada-card-18-pos-correcoes.md`).

## 5. Resultados, benefícios e limitações

**Benefícios alcançados**

- `TransporteArtesao.tsx` passou de 253 para 46 linhas, deixando clara a composição da tela logo na primeira leitura.
- O estado do código de rastreio e a consulta de pedidos ficaram isolados em `RastreioEtiqueta.tsx`, evitando re-renderizações desnecessárias na calculadora e nas opções de envio.
- Cada bloco agora pode ser mantido e testado com menos dependências e menor risco de regressão cruzada.

**Limitações e melhorias futuras**

- `ConfiguracoesEnvio.tsx` ainda reúne três cartões relacionados (calculadora de frete, opções/prazos e orientações de embalagem). Caso a calculadora ou as regras de embalagem cresçam com novas integrações, faz sentido extrair cada cartão para um componente próprio em uma próxima iteração.
