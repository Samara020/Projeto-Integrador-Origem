import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { validarImagens } from "../lib/imagens";
import { obrigatorio } from "../middleware/validacao";

extendZodWithOpenApi(z);

export const schemaProduto = z.object({
  nome: z.string().min(2),
  descricao: z.string().optional(),
  categoria: z.string().min(1),
  tecnica: z.string().min(1),
  origem: z.string().min(1),
  preco: z.number().positive(),
  modalidadeProducao: z.enum(["PECA_UNICA", "PRONTA_ENTREGA", "SOB_ENCOMENDA"]),
  estoque: z.number().int().nonnegative(),
  prazoProducaoDias: z.number().int().nonnegative().nullable().optional(),
  capacidadeProducao: z.number().int().nonnegative().nullable().optional(),
  imagens: z
    .array(z.string())
    .default([])
    .superRefine((imagens, ctx) => {
      const erro = validarImagens(imagens);
      if (erro) ctx.addIssue({ code: "custom", message: erro });
    }),
  sku: z.string().optional(),
  material: z.string().optional(),
  dimensoes: z.string().optional(),
  peso: z.number().positive().optional(),
  informacoesOrigem: z.string().optional(),
  certificado: z.string().optional(),
});

export const schemaPerfil = z.object({
  nomeArtistico: z.string().trim().min(1, "Informe o nome artístico.").max(150),
  regiao: z.string().trim().max(150).default(""),
  biografia: z.string().max(5000).default(""),
  tecnicas: z.array(z.string().trim().max(100)).max(20).default([]),
  foto: z.string().max(2_000_000).nullable().optional(),
  fotoCapa: z.string().max(2_000_000).nullable().optional(),
  contato: z
    .object({
      telefone: z.string().trim().max(20).default(""),
      redesSociais: z.string().trim().max(200).default(""),
    })
    .default({ telefone: "", redesSociais: "" }),
  certificacoes: z.array(z.string().trim().max(150)).max(20).default([]),
  dadosBancarios: z.string().trim().max(300).default(""),
});

export const schemaAdicionarItem = z.object({
  produtoId: z.string(),
  quantidade: z.number().int().positive().default(1),
});

export const schemaAtualizarQuantidade = z.object({
  quantidade: z.number().int().min(1),
}).strict();

export const schemaCheckout = z.object({
  opcaoEnvioId: z.enum(["economico", "expresso"]).optional(),
  enderecoEntrega: z.object(
    {
      cep: z
        .string(obrigatorio("Informe o CEP."))
        .trim()
        .min(1, "Informe o CEP.")
        .regex(/^(\d{5}-?\d{3}|\d{8})$/, "CEP invalido."),
      rua: z
        .string(obrigatorio("Informe a rua de entrega."))
        .trim()
        .min(1, "Informe a rua de entrega.")
        .max(150, "A rua deve ter no maximo 150 caracteres."),
      numero: z
        .string(obrigatorio("Informe o numero do endereco."))
        .trim()
        .min(1, "Informe o numero do endereco.")
        .max(20, "O numero deve ter no maximo 20 caracteres."),
      bairro: z.string().trim().max(100).optional(),
      cidade: z.string().trim().max(100).optional(),
      cpf: z
        .string()
        .trim()
        .regex(/^(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/, "CPF invalido.")
        .optional(),
    },
    obrigatorio("Preencha o endereco de entrega.")
  ),
});

const STATUS_PRODUCAO = [
  "NOVO",
  "EM_PRODUCAO",
  "PRONTO",
  "ENVIADO",
  "ENTREGUE",
  "CANCELADO",
] as const;

export const schemaStatus = z
  .object({
    statusProducao: z
      .enum(STATUS_PRODUCAO, { error: "Status de producao invalido." })
      .optional(),
    status: z
      .enum(STATUS_PRODUCAO, { error: "Status de producao invalido." })
      .optional(),
    codigoRastreioCorreios: z.string().trim().min(1).max(50).nullish(),
    codigoRastreio: z.string().trim().min(1).max(50).nullish(),
  })
  .superRefine((d, ctx) => {
    if (!d.statusProducao && !d.status) {
      ctx.addIssue({
        code: "custom",
        path: ["statusProducao"],
        message: "Informe o status de producao.",
      });
    }
  })
  .transform((d) => ({
    statusProducao: (d.statusProducao ?? d.status)!,
    codigoRastreio: d.codigoRastreioCorreios ?? d.codigoRastreio ?? null,
  }))
  .refine((d) => d.statusProducao !== "ENVIADO" || !!d.codigoRastreio, {
    path: ["codigoRastreioCorreios"],
    message: "Informe o codigo de rastreio para marcar como enviado.",
  });

export const schemaPagamento = z
  .object({
    pedidoId: z
      .string(obrigatorio("Informe o pedido."))
      .trim()
      .min(1, "Informe o pedido."),
    metodoPagamento: z.enum(["CARTAO_CREDITO", "PIX", "BOLETO"], {
      error: "Metodo de pagamento invalido. Opcoes: PIX, CARTAO_CREDITO, BOLETO.",
    }),
    tokenCartao: z.string().trim().nullable().default(null),
    idempotencyKey: z.string().trim().min(1).max(120).optional(),
    eventoId: z.string().trim().min(1).max(120).optional(),
    simularFalha: z.boolean().optional(),
    resultado: z.enum(["APROVADO", "RECUSADO", "EXPIRADO"]).optional(),
    motivoFalha: z.string().trim().max(250).optional(),
  })
  .refine((d) => d.metodoPagamento !== "CARTAO_CREDITO" || !!d.tokenCartao, {
    path: ["tokenCartao"],
    message: "Confira os dados do cartao.",
  });

export const schemaNovaAvaliacao = z.object({
  pedidoId: z.string(),
  produtoId: z.string(),
  nota: z.number().int().min(1).max(5),
  comentario: z.string().optional(),
});

export const schemaAcaoModeracao = z.object({
  acao: z.enum(["REMOVER", "MANTER"]),
});

export const schemaTicket = z.object({
  assunto: z.string().min(2),
  mensagem: z.string().min(2),
  pedidoId: z.string().optional(),
  prioridade: z.enum(["NORMAL", "ALTA"]).optional(),
});

export const schemaMensagemTicket = z.object({
  texto: z.string().trim().min(1).max(10000),
});

export const schemaStatusTicket = z.object({
  status: z.enum(["ABERTO", "ESCALADO_HUMANO", "RESOLVIDO"]),
});

export const schemaResultadoBenchmark = z
  .object({
    medidoEm: z.string().datetime(),
    cenario: z.string().trim().min(1).max(80),
    destino: z.string().trim().min(1).max(120),
    totalRequisicoes: z.number().int().positive().max(100_000),
    requisicoesBemSucedidas: z.number().int().nonnegative(),
    requisicoesFalhas: z.number().int().nonnegative(),
    timeouts: z.number().int().nonnegative(),
    latenciaMs: z.object({
      media: z.number().nonnegative(),
      minimo: z.number().nonnegative(),
      maximo: z.number().nonnegative(),
      p95: z.number().nonnegative(),
      p99: z.number().nonnegative(),
    }),
    desvioPadraoMs: z.number().nonnegative(),
    jitterMs: z.number().nonnegative(),
    vazao: z.object({
      requisicoesPorSegundo: z.number().nonnegative(),
      kilobytesPorSegundo: z.number().nonnegative(),
      bytesTransferidos: z.number().int().nonnegative(),
    }),
    perdaPercentual: z.number().min(0).max(100),
  })
  .strict()
  .refine(
    (resultado) =>
      resultado.requisicoesBemSucedidas + resultado.requisicoesFalhas ===
        resultado.totalRequisicoes &&
      resultado.timeouts <= resultado.requisicoesFalhas,
    { message: "Contagens de requisição inconsistentes." },
  );

export const schemaFrete = z.object({
  cep: z.string().regex(/^\d{5}-?\d{3}$/, "CEP inválido."),
  pesoKg: z.number().positive().max(1000),
  dimensoes: z.object({
    altura: z.number().positive(),
    largura: z.number().positive(),
    profundidade: z.number().positive(),
  }),
  opcaoEnvioId: z.string().optional(),
});

export const schemaPerfilAdmin = z.object({
  nome: z.string().trim().min(1, "Informe o nome de quem administra.").max(150),
  funcao: z.string().max(100).optional(),
  telefone: z.string().max(20).optional(),
});

export const schemaSenhaAdmin = z.object({
  senhaAtual: z.string().min(1, "Informe a senha atual."),
  novaSenha: z.string().min(8, "Use pelo menos 8 caracteres."),
  confirmacao: z.string().min(1, "Confirme a nova senha."),
}).refine((d) => d.novaSenha === d.confirmacao, "As senhas não coincidem.");

export const schemaPersonalizacao = z.object({
  cor: z.string().max(100).optional(),
  tamanho: z.string().max(100).optional(),
  inscricao: z.string().max(200).optional(),
  detalhes: z.string().max(5000).optional(),
  mensagem: z.string().max(5000),
});

export const schemaOpcaoEnvio = z.object({
  opcaoId: z.string(),
  ativa: z.boolean(),
});

export const schemaCompraDemo = z.object({
  tentativaId: z.string(),
  usuario: z.string(),
  produtoId: z.string(),
  quantidade: z.number().int().positive(),
});
