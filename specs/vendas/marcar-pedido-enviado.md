# Spec: Marcar pedido como enviado (contexto Vendas)

Escrita antes do código (SDD, opção 3 do enunciado da Parte 3). O cenário de critérios vira o
`backend/app/tests/features/marcar-pedido-enviado.feature`, executado pelo Cucumber.

## Objetivo

A artesã marca o pedido como enviado informando o código de rastreio, para que o comprador
acompanhe a entrega sem precisar perguntar a ela (HU-14).

## Linguagem

Pedido, Item do pedido, Situação do pedido (Novo, Pago, Em produção, Pronto, Enviado, Entregue,
Cancelado), Código de rastreio, Loja, Dinheiro, Preço congelado, Frete.

## Regras

- **I1.** Todo pedido tem pelo menos um item.
- **I2.** `subtotal = preço congelado × quantidade` e `total = soma dos subtotais + frete`.
- **I4.** A situação só muda por transição permitida; Entregue e Cancelado são finais. A loja
  nunca marca um pedido como Novo ou Pago (isso é do checkout e do pagamento).
- **I5.** Só passa para Enviado com um Código de rastreio.
- **I6.** Só a loja dona dos itens altera a situação; pedido com itens de várias lojas é dividido
  antes.

## Critérios

```gherkin
Funcionalidade: Marcar pedido como enviado
  Cenário: Artesã tenta marcar o pedido como enviado sem código de rastreio
    Dado que a artesã "Socorro" tem o pedido 1042 na situação "Pronto"
    Quando ela marca o pedido 1042 como "Enviado" sem informar o código de rastreio
    Então o pedido 1042 continua na situação "Pronto"
    E ela vê a mensagem "Informe o código de rastreio para marcar como enviado."
```

Os outros três critérios da HU (envio com código, pedido final responde 409, outra loja recebe
404) ficam nos testes unitários do agregado e nos testes de API já existentes (TC07).

## Eventos

Publicados pelo agregado: `PedidoEmProducao`, `PedidoPronto`, `PedidoEnviado`,
`PedidoEntregue`, `PedidoCancelado`. Consumidor futuro: Atendimento (aviso ao comprador).

## Fora do escopo

Checkout, pagamento e divisão do pedido multiloja em subpedidos.

## Tarefas

- [x] Testes dos objetos de valor e do agregado (vermelho)
- [x] Agregado `Pedido`, objetos de valor e erros de domínio (verde)
- [x] Caso de uso `AtualizarSituacaoPedido` e porta `PedidoRepository`
- [x] Repositório Prisma de Vendas e tradução de erro de domínio para HTTP (refatoração)
- [x] Cenário Gherkin executando na esteira
