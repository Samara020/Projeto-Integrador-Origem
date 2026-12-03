# language: pt
Funcionalidade: Marcar pedido como enviado
  Como artesã, quero marcar o pedido como enviado informando o código de rastreio,
  para que o comprador acompanhe a entrega sem precisar me perguntar.

  Cenário: Artesã tenta marcar o pedido como enviado sem código de rastreio
    Dado que a artesã "Socorro" tem o pedido 1042 na situação "Pronto"
    Quando ela marca o pedido 1042 como "Enviado" sem informar o código de rastreio
    Então o pedido 1042 continua na situação "Pronto"
    E ela vê a mensagem "Informe o código de rastreio para marcar como enviado."
