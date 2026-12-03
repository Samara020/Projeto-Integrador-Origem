import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from "@asteasolutions/zod-to-openapi";
import type { OpenAPIObject } from "openapi3-ts/oas31";
import { z } from "zod";
import {
  schemaAtualizarQuantidade,
  schemaAcaoModeracao,
  schemaCompraDemo,
  schemaCheckout,
  schemaFrete,
  schemaMensagemTicket,
  schemaNovaAvaliacao,
  schemaOpcaoEnvio,
  schemaPagamento,
  schemaPerfil,
  schemaPerfilAdmin,
  schemaPersonalizacao,
  schemaProduto,
  schemaSenhaAdmin,
  schemaStatus,
  schemaStatusTicket,
  schemaTicket,
  schemaResultadoBenchmark,
} from "./schemas/api.schemas";

extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

const schemas = {
  ProductCreate: registry.register("ProductCreate", schemaProduto),
  ProductUpdate: registry.register("ProductUpdate", schemaProduto.partial()),
  ArtisanProfile: registry.register("ArtisanProfile", schemaPerfil),
  CartItemQuantity: registry.register("CartItemQuantity", schemaAtualizarQuantidade),
  Checkout: registry.register("Checkout", schemaCheckout),
  OrderProductionStatus: registry.register("OrderProductionStatus", schemaStatus),
  Payment: registry.register("Payment", schemaPagamento),
  ReviewCreate: registry.register("ReviewCreate", schemaNovaAvaliacao),
  TicketCreate: registry.register("TicketCreate", schemaTicket),
  ShippingQuote: registry.register("ShippingQuote", schemaFrete),
  AdminProfileUpdate: registry.register("AdminProfileUpdate", schemaPerfilAdmin),
  AdminPasswordUpdate: registry.register("AdminPasswordUpdate", schemaSenhaAdmin),
  NetworkBenchmark: registry.register("NetworkBenchmark", schemaResultadoBenchmark),
  Registration: registry.register(
    "Registration",
    z.object({
      nome: z.string().trim().min(2),
      email: z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/),
      senha: z.string().min(8),
      papel: z.enum(["COMPRADOR", "ARTESAO", "ADMINISTRADOR"]),
      codigoConvite: z.string().optional(),
    })
  ),
  Login: registry.register(
    "Login",
    z.object({ email: z.string().min(1), senha: z.string().min(1) })
  ),
  Email: registry.register(
    "Email",
    z.object({ email: z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/) })
  ),
  PasswordReset: registry.register(
    "PasswordReset",
    z.object({
      token: z.string().min(1),
      novaSenha: z.string().min(8).optional(),
      senha: z.string().min(8).optional(),
    }).refine((body) => Boolean(body.novaSenha ?? body.senha))
  ),
  AdminProductDecision: registry.register(
    "AdminProductDecision",
    z.object({
      status: z.enum(["APROVADA", "REPROVADA"]),
      justificativa: z.string().optional(),
    })
  ),
  StockUpdate: registry.register(
    "StockUpdate",
    z.object({
      estoque: z.number().int().nonnegative().optional(),
      situacao: z.string().optional(),
      pausada: z.boolean().optional(),
    })
  ),
  PersonalizationCreate: registry.register("PersonalizationCreate", schemaPersonalizacao),
  CartItemAddEffective: registry.register(
    "CartItemAddEffective",
    z.object({
      produtoId: z.string(),
      quantidade: z.number().int().positive(),
    })
  ),
  ReviewModeration: registry.register("ReviewModeration", schemaAcaoModeracao),
  TicketMessage: registry.register("TicketMessage", schemaMensagemTicket),
  TicketStatus: registry.register("TicketStatus", schemaStatusTicket),
  ShippingOption: registry.register("ShippingOption", schemaOpcaoEnvio),
  DemoPurchase: registry.register("DemoPurchase", schemaCompraDemo),
  Error: registry.register(
    "Error",
    z.object({
      mensagem: z.string(),
      erros: z.array(z.object({ campo: z.string(), mensagem: z.string() })).optional(),
    })
  ),
};

type HttpMethod = "get" | "post" | "put" | "delete";
type Parameter = {
  name: string;
  description: string;
  schema: Record<string, unknown>;
  example?: string | number | boolean;
  required?: boolean;
  style?: string;
  explode?: boolean;
};
type Endpoint = {
  method: HttpMethod;
  path: string;
  tag: string;
  summary: string;
  description: string;
  example: unknown;
  status?: number;
  bodySchema?: keyof typeof schemas;
  bodyExample?: unknown;
  bodyDescription?: string;
  pathParameters?: Parameter[];
  queryParameters?: Parameter[];
  headerParameters?: Parameter[];
  roles?: string[];
  errors?: number[];
  deprecated?: boolean;
  aliasOf?: string;
  errorExamples?: Record<number, unknown>;
  unhandledAsyncFailure?: boolean;
};

const query = (
  name: string,
  description: string,
  schema: Record<string, unknown> = { type: "string" },
  example?: Parameter["example"]
): Parameter => ({ name, description, schema, example });

const pathId = (name = "id", description = "Identificador do recurso. IDs são strings na API.") =>
  ({
    name,
    description,
    schema: { type: "string" },
    example: "2001",
    required: true,
  }) satisfies Parameter;

const endpoints: Endpoint[] = [
  {
    method: "post", path: "/auth/register", tag: "Autenticação", summary: "Cadastrar usuário",
    description: "Cria uma conta e retorna os dados de sessão junto com o token Bearer. Para o papel ADMINISTRADOR, codigoConvite é validado pelo serviço.",
    bodySchema: "Registration", bodyDescription: "Dados cadastrais. nome exige pelo menos 2 caracteres; senha, 8. codigoConvite só é necessário para ADMINISTRADOR.",
    bodyExample: { nome: "Joana Silva", email: "joana@example.com", senha: "senhaSegura123", papel: "COMPRADOR" },
    status: 201, example: { id: "1001", nome: "Joana Silva", email: "joana@example.com", papel: "COMPRADOR", criadoEm: "2026-12-02T18:00:00.000Z", token: "eyJhbGciOi...", tipo: "Bearer", usuario: { id: "1001", nome: "Joana Silva", papel: "COMPRADOR" } },
    errors: [400, 403, 409],
  },
  {
    method: "post", path: "/auth/login", tag: "Autenticação", summary: "Iniciar sessão",
    description: "Autentica por e-mail e senha. Após o limite configurado de tentativas inválidas, retorna 429 com o cabeçalho Retry-After.",
    bodySchema: "Login", bodyExample: { email: "joana@example.com", senha: "senhaSegura123" },
    example: { token: "eyJhbGciOi...", tipo: "Bearer", usuario: { id: "1001", nome: "Joana Silva", papel: "COMPRADOR" } },
    errors: [400, 401, 429],
  },
  {
    method: "post", path: "/auth/logout", tag: "Autenticação", summary: "Encerrar sessão",
    description: "Revoga o token Bearer apresentado; novas chamadas com ele retornam 401.",
    roles: ["qualquer usuário autenticado"], example: { mensagem: "Sessão encerrada com sucesso." },
  },
  {
    method: "post", path: "/auth/recuperar-senha", tag: "Autenticação", summary: "Solicitar redefinição de senha",
    description: "Envia as instruções quando o e-mail existir. A resposta não revela se a conta está cadastrada; o token só aparece no servidor de teste descartável.",
    bodySchema: "Email", bodyExample: { email: "joana@example.com" },
    example: { mensagem: "Se o e-mail estiver cadastrado, enviamos as instruções para redefinição de senha." },
    errors: [400],
  },
  {
    method: "post", path: "/auth/redefinir-senha", tag: "Autenticação", summary: "Redefinir senha",
    description: "Valida o token de recuperação e senha mínima de 8 caracteres; aceita novaSenha ou o alias senha.",
    bodySchema: "PasswordReset", bodyExample: { token: "token-de-recuperacao", novaSenha: "novaSenhaSegura123" },
    example: { mensagem: "Senha redefinida com sucesso." }, errors: [400, 401, 404],
  },
  {
    method: "get", path: "/health", tag: "Sistema", summary: "Verificar saúde da API",
    description: "Executa uma consulta simples ao banco. A mesma rota está disponível sob o prefixo /api.",
    example: { status: "ok" }, errors: [503],
    errorExamples: { 503: { status: "indisponivel" } },
  },
  {
    method: "get", path: "/__test/identity", tag: "Sistema", summary: "Inspecionar identidade de teste",
    description: "Rota de diagnóstico disponível somente quando NODE_ENV=test. Fora desse ambiente retorna 404.",
    example: { environment: "test", database: "origem_test", nodeVersion: "v20.0.0" },
    errors: [404, 503],
    errorExamples: {
      404: { error: "Not found" },
      503: { error: "Não foi possível confirmar o banco de teste ativo." },
    },
  },
  {
    method: "get", path: "/categorias", tag: "Catálogo", summary: "Listar categorias",
    description: "Lista as categorias disponíveis para o catálogo.",
    example: [{ id: "1", nome: "Cerâmica", descricao: "Peças em cerâmica" }],
  },
  {
    method: "get", path: "/tecnicas", tag: "Catálogo", summary: "Listar técnicas",
    description: "Lista as técnicas distintas presentes nos produtos.",
    example: [{ id: "Cerâmica manual", nome: "Cerâmica manual" }],
  },
  {
    method: "get", path: "/regioes", tag: "Catálogo", summary: "Listar regiões",
    description: "Lista as origens distintas presentes nos produtos.",
    example: [{ id: "Caruaru, Pernambuco", nome: "Caruaru, Pernambuco" }],
  },
  {
    method: "get", path: "/indicadores", tag: "Catálogo", summary: "Consultar indicadores públicos",
    description: "Retorna contagens de artesãos e produtos e a média/quantidade de avaliações.",
    example: { totalArtesaos: 12, totalProdutos: 34, avaliacaoMedia: 4.7, totalAvaliacoes: 23 },
  },
  {
    method: "get", path: "/produtos", tag: "Produtos", summary: "Listar produtos públicos",
    description: "Lista produtos públicos com envelope paginado. avaliacaoMin é aceito pelo repositório, mas atualmente não é encaminhado pelo serviço; portanto, não filtra resultados. limite é limitado a 1..50.",
    queryParameters: [
      query("termo", "Busca textual do catálogo."),
      query("categoria", "Filtra pelo nome da categoria."),
      query("tecnica", "Filtra pela técnica."),
      query("regiao", "Filtra pela origem/região."),
      query("origem", "Filtra pela origem."),
      query("disponivel", "Quando true, restringe a itens disponíveis.", { type: "boolean" }, true),
      query("destaque", "Quando true, restringe aos itens marcados como destaque.", { type: "boolean" }, false),
      query("precoMax", "Preço máximo inclusivo.", { type: "number", minimum: 0 }, 250),
      query("pecaUnica", "Quando true, restringe a peças únicas.", { type: "boolean" }, false),
      query("avaliacaoMin", "O parâmetro é recebido, mas atualmente não tem efeito: o serviço não o envia ao repositório.", { type: "number", minimum: 0, maximum: 5 }, 4),
      query("ordenar", "Ordenação por preço (menor-preco ou maior-preco).", { type: "string", enum: ["menor-preco", "maior-preco"] }),
      query("pagina", "Página, padrão 1.", { type: "integer", minimum: 1 }, 1),
      query("limite", "Itens por página, padrão 10 e máximo 50.", { type: "integer", minimum: 1, maximum: 50 }, 10),
    ],
    example: { total: 1, pagina: 1, limite: 10, itens: [{ id: "2001", nome: "Vaso de barro", preco: 160, sku: "ORG-002001", imagemPrincipal: "/produtos/vaso.jpg", artesao: { id: "1001", nome: "Ateliê Raízes" }, seloAtivo: true, regiao: { id: "Caruaru, PE", nome: "Caruaru, PE" }, modalidadeProducao: "PRONTA_ENTREGA", disponibilidade: "DISPONIVEL", material: "Barro", dimensoes: "20cm", peso: 1.2, certificado: null, informacoesOrigem: "Caruaru", prazoProducaoDias: null, capacidadeProducao: null }] },
    errors: [500],
  },
  {
    method: "get", path: "/painel/produtos/recomendacoes", tag: "Painéis", summary: "Consultar recomendações no painel",
    description: "Rota protegida do painel. Retorna o resultado do serviço de recomendação, incluindo fonte (ia ou baseline), sem o cabeçalho X-Recomendacao-Fonte. É distinta da rota pública /produtos/recomendacoes.",
    queryParameters: [query("produtoId", "Produto de referência opcional.")],
    roles: ["qualquer usuário autenticado"],
    example: { recomendados: [{ id: "2002", nome: "Peça recomendada", preco: 120, imagemPrincipal: "/produtos/peca.jpg", tecnica: "Cerâmica", artesao: { id: "1002", nome: "Artesã" }, seloAtivo: true, regiao: { id: "Agreste, PE", nome: "Agreste, PE" }, modalidadeProducao: "PRONTA_ENTREGA", disponibilidade: "DISPONIVEL" }], produtosRecomendados: [{ id: "2002", nome: "Peça recomendada", preco: 120, imagemPrincipal: "/produtos/peca.jpg", tecnica: "Cerâmica", artesao: { id: "1002", nome: "Artesã" }, seloAtivo: true, regiao: { id: "Agreste, PE", nome: "Agreste, PE" }, modalidadeProducao: "PRONTA_ENTREGA", disponibilidade: "DISPONIVEL" }], fonte: "baseline" },
    errors: [401],
  },
  {
    method: "get", path: "/produtos/{id}", tag: "Produtos", summary: "Consultar produto",
    description: "Consulta um produto público aprovado e visível. Produtos inexistentes ou não públicos retornam 404.",
    pathParameters: [pathId()], example: { id: "2001", nome: "Vaso de barro", preco: 160, sku: "ORG-002001", statusValidacao: "APROVADA", modalidadeProducao: "PRONTA_ENTREGA", seloAtivo: true, disponibilidade: "DISPONIVEL", descricao: "Peça feita à mão", imagens: ["/produtos/vaso.jpg"], categoria: { id: "1", nome: "Cerâmica" }, tecnica: "Modelagem manual", estoque: 2, totalAvaliacoes: 0, material: "Barro", dimensoes: "20cm", peso: 1.2, certificado: null, informacoesOrigem: "Caruaru", prazoProducaoDias: null, capacidadeProducao: null, regiao: { id: "Caruaru, PE", nome: "Caruaru, PE" }, artesao: { id: "1001", nome: "Ateliê Raízes", loja: "Ateliê Raízes" } },
    errors: [404],
  },
  {
    method: "get", path: "/produtos/comparar", tag: "Produtos", summary: "Comparar produtos",
    description: "Compara os produtos com os IDs informados. O serviço aceita uma lista separada por vírgulas.",
    queryParameters: [query("ids", "IDs de produtos separados por vírgula.", { type: "string" }, "2001,2002")],
    example: { produtosComparados: [{ id: "2001", nome: "Vaso A", preco: 160, tecnica: "Cerâmica" }] },
    errors: [500],
  },
  {
    method: "get", path: "/produtos/recomendacoes", tag: "Produtos", summary: "Recomendar produtos",
    description: "Endpoint público de recomendações. Retorna os dois aliases usados pelo controller e define X-Recomendacao-Fonte como ia ou baseline. Resultados vindos da IA também podem incluir motivo e score; no baseline esses campos são omitidos. A rota de recomendações do painel montada posteriormente usa o mesmo caminho e fica sombreada por esta rota.",
    queryParameters: [
      query("produtoId", "Produto de referência, excluído das recomendações."),
      query("categoria", "Critério de categoria."),
      query("tecnica", "Critério de técnica."),
      query("regiao", "Critério de região."),
      query("limite", "Limite configurado pelo serviço de recomendação (1 a 20).", { type: "integer", minimum: 1, maximum: 20 }),
    ],
    example: { recomendados: [{ id: "2002", nome: "Peça recomendada", preco: 120, imagemPrincipal: "/produtos/peca.jpg", artesao: { id: "1002", nome: "Artesã" }, seloAtivo: true, regiao: { id: "Agreste, PE", nome: "Agreste, PE" }, modalidadeProducao: "PRONTA_ENTREGA", disponibilidade: "DISPONIVEL" }], produtosRecomendados: [{ id: "2002", nome: "Peça recomendada", preco: 120, imagemPrincipal: "/produtos/peca.jpg", tecnica: "Cerâmica" }] },
    errors: [500],
  },
  {
    method: "post", path: "/produtos", tag: "Produtos", summary: "Cadastrar produto",
    description: "Cria produto de artesão. Produtos começam pendentes de validação; peça única não pode ter estoque superior a uma unidade.",
    bodySchema: "ProductCreate", bodyExample: { nome: "Vaso de barro", descricao: "Feito à mão", categoria: "Cerâmica", tecnica: "Modelagem", origem: "Caruaru, PE", preco: 160, modalidadeProducao: "PECA_UNICA", estoque: 1, imagens: ["/produtos/vaso.jpg"] },
    roles: ["ARTESAO"], status: 201, example: { id: "2001", sku: "ORG-002001", statusValidacao: "PENDENTE", criadoEm: "2026-12-02T18:00:00.000Z" },
    errors: [400, 401, 403, 409],
  },
  {
    method: "put", path: "/produtos/{id}", tag: "Produtos", summary: "Atualizar produto próprio",
    description: "Atualiza parcialmente o produto do artesão autenticado. Valida posse e invariantes de peça única antes de persistir.",
    pathParameters: [pathId()], bodySchema: "ProductUpdate", bodyExample: { preco: 180, descricao: "Descrição atualizada" },
    roles: ["ARTESAO"], example: { id: "2001", preco: 180, atualizadoEm: "2026-12-02T18:00:00.000Z" },
    errors: [400, 401, 403, 404],
  },
  {
    method: "delete", path: "/produtos/{id}", tag: "Produtos", summary: "Inativar produto próprio",
    description: "Inativa o produto do artesão. O produto pode ser excluído fisicamente quando não há itens de pedido associados; caso contrário, é inativado logicamente.",
    pathParameters: [pathId()], roles: ["ARTESAO"], example: { mensagem: "Produto inativado com sucesso." },
    errors: [401, 403, 404],
  },
  {
    method: "get", path: "/artesao/pecas", tag: "Produtos", summary: "Listar peças do artesão",
    description: "Lista as peças do artesão autenticado e suas contagens por situação.",
    queryParameters: [query("situacao", "Filtro exato de situação: ATIVO, INATIVO, ESGOTADO ou ESTOQUE_BAIXO.")],
    roles: ["ARTESAO"], example: { total: 1, pagina: 1, limite: 20, contagem: { ATIVO: 1, INATIVO: 0, ESGOTADO: 0, ESTOQUE_BAIXO: 0 }, itens: [{ id: "2001", nome: "Vaso de barro", sku: "ORG-002001", imagemPrincipal: "/produtos/vaso.jpg", estoque: 1, situacao: "ATIVO" }] },
  },
  {
    method: "put", path: "/artesao/pecas/{id}/estoque", tag: "Produtos", summary: "Atualizar estoque de peça própria",
    description: "Atualiza estoque e/ou pausa a peça. Campos são opcionais, mas pelo menos estoque, situacao ou pausada precisa produzir alteração para persistir.",
    pathParameters: [pathId()], bodySchema: "StockUpdate", bodyExample: { estoque: 2, situacao: "ATIVO" },
    roles: ["ARTESAO"], example: { id: "2001", estoque: 2, situacao: "ATIVO" },
    errors: [400, 401, 403, 404],
  },
  {
    method: "get", path: "/admin/produtos/pendentes", tag: "Moderação de produtos", summary: "Listar produtos para validação",
    description: "Lista produtos com dados de origem e decisão de validação; o filtro status é opcional.",
    queryParameters: [query("status", "Filtra por status de validação.", { type: "string", enum: ["PENDENTE", "APROVADA", "REPROVADA"] })],
    roles: ["ADMINISTRADOR"], example: { total: 1, itens: [{ id: "2001", nome: "Vaso de barro", sku: "ORG-002001", imagemPrincipal: "/produtos/vaso.jpg", artesao: { id: "1001", nome: "Ateliê Raízes" }, tecnica: "Modelagem", regiao: "Caruaru, PE", enviadoEm: "2026-12-02T18:00:00.000Z", informacoesOrigem: "Produção local", certificado: null, material: "Barro", dimensoes: "20cm", peso: 1.2, prazoProducaoDias: null, capacidadeProducao: null, statusValidacao: "PENDENTE", justificativa: null, decididoPorId: null, decididoEm: null }] },
    errors: [401, 403],
  },
  {
    method: "put", path: "/admin/produtos/{id}/validacao", tag: "Moderação de produtos", summary: "Decidir validação de produto",
    description: "Aprova ou reprova a validação de origem. Reprovação exige justificativa não vazia; serviço atual não exige mínimo de 10 caracteres nem rejeita nova decisão.",
    pathParameters: [pathId()], bodySchema: "AdminProductDecision", bodyExample: { status: "REPROVADA", justificativa: "Documentação de origem insuficiente." },
    roles: ["ADMINISTRADOR"], example: { id: "2001", statusValidacao: "REPROVADA", seloAtivo: false },
    errors: [400, 401, 403, 404],
  },
  {
    method: "post", path: "/produtos/{id}/personalizacoes", tag: "Personalizações", summary: "Solicitar personalização",
    description: "Registra uma solicitação de personalização para produto aprovado. É necessário preencher alguma opção ou escrever uma mensagem com ao menos 10 caracteres.",
    pathParameters: [pathId()], bodySchema: "PersonalizationCreate", bodyExample: { cor: "Azul", mensagem: "Gostaria desta peça em azul." },
    roles: ["COMPRADOR"], status: 201, example: { id: "501", produtoId: "2001", cor: "Azul", tamanho: "", inscricao: "", detalhes: "", mensagem: "Gostaria desta peça em azul.", status: "PENDENTE", criadoEm: "2026-12-02T18:00:00.000Z", nomeProduto: "Vaso de barro", imagemPrincipal: "/produtos/vaso.jpg", artesaoNome: "Ateliê Raízes", prazoAdicionalDias: null, precoAdicional: 0 },
    errors: [400, 401, 403, 404],
  },
  {
    method: "get", path: "/comprador/personalizacoes", tag: "Personalizações", summary: "Listar personalizações do comprador",
    description: "Lista as solicitações do comprador autenticado.",
    roles: ["COMPRADOR"], example: [{ id: "501", produtoId: "2001", cor: "Azul", tamanho: "", inscricao: "", detalhes: "", mensagem: "Gostaria desta peça em azul.", status: "PENDENTE", criadoEm: "2026-12-02T18:00:00.000Z", nomeProduto: "Vaso de barro", imagemPrincipal: "/produtos/vaso.jpg", artesaoNome: "Ateliê Raízes", prazoAdicionalDias: null, precoAdicional: 0 }],
  },
  {
    method: "get", path: "/artesao/perfil", tag: "Perfis", summary: "Consultar perfil privado do artesão",
    description: "Retorna os dados do perfil do artesão autenticado, incluindo dados bancários fornecidos no próprio cadastro.",
    roles: ["ARTESAO"], example: { nomeArtistico: "Ana Cerâmica", regiao: "Caruaru, PE", biografia: "Ceramista", tecnicas: ["Cerâmica"], foto: null, fotoCapa: null, contato: { telefone: "", redesSociais: "" }, certificacoes: [], dadosBancarios: "" },
  },
  {
    method: "put", path: "/artesao/perfil", tag: "Perfis", summary: "Salvar perfil do artesão",
    description: "Atualiza os dados de perfil e contato do artesão.",
    bodySchema: "ArtisanProfile", bodyExample: { nomeArtistico: "Ana Cerâmica", regiao: "Caruaru, PE", biografia: "Ceramista", tecnicas: ["Cerâmica"], contato: { telefone: "81999990000", redesSociais: "@anaceramica" }, certificacoes: [], dadosBancarios: "" },
    roles: ["ARTESAO"], example: { nomeArtistico: "Ana Cerâmica", atualizadoEm: "2026-12-02T18:00:00.000Z" },
    errors: [400, 401, 403],
  },
  {
    method: "get", path: "/artesao/{id}/perfil", tag: "Perfis", summary: "Consultar perfil público de artesão",
    description: "Retorna o perfil público e os produtos relacionados ao artesão.",
    pathParameters: [pathId()], example: { id: "1001", nome: "Ana", nomeLoja: "Ana Cerâmica", biografia: "Ceramista", regiao: "Caruaru", foto: null, tecnica: "Cerâmica", especialidade: "Cerâmica", verificado: true, historia: [], citacao: "", imagens: [], avaliacaoMedia: 4.8, totalAvaliacoes: 10, pecasVendidas: 5, produtos: [] },
    errors: [404],
  },
  {
    method: "get", path: "/carrinho", tag: "Carrinho", summary: "Consultar carrinho",
    description: "Retorna os itens e o total calculado a partir dos preços atuais.",
    roles: ["COMPRADOR"], example: { itens: [{ produtoId: "2001", quantidade: 1, precoUnitario: 160, nome: "Vaso de barro", imagemPrincipal: "/produtos/vaso.jpg" }], valorTotal: 160 },
  },
  {
    method: "post", path: "/carrinho/itens", tag: "Carrinho", summary: "Adicionar item ao carrinho",
    description: "A implementação exige produtoId e quantidade inteira positiva. Embora o Zod schema declarado defina default 1, a rota não atribui o resultado do parse a req.body; portanto omitir quantidade não aplica esse default e pode falhar na validação do serviço.",
    bodySchema: "CartItemAddEffective", bodyExample: { produtoId: "2001", quantidade: 1 },
    roles: ["COMPRADOR"], example: { mensagem: "Item adicionado ao carrinho com sucesso." },
    errors: [400, 401, 403, 404, 409],
  },
  {
    method: "put", path: "/carrinho/itens/{produtoId}", tag: "Carrinho", summary: "Atualizar quantidade do item",
    description: "Atualiza para a quantidade absoluta. A quantidade deve ser inteiro maior ou igual a 1; a rota rejeita campos adicionais.",
    pathParameters: [pathId("produtoId", "ID do produto no carrinho.")], bodySchema: "CartItemQuantity", bodyExample: { quantidade: 3 },
    roles: ["COMPRADOR"], example: { mensagem: "Item atualizado no carrinho." }, errors: [400, 401, 403, 404, 409],
  },
  {
    method: "delete", path: "/carrinho/itens/{produtoId}", tag: "Carrinho", summary: "Remover item do carrinho",
    pathParameters: [pathId("produtoId", "ID do produto no carrinho.")],
    description: "Remove o produto do carrinho do comprador autenticado.",
    roles: ["COMPRADOR"], example: { mensagem: "Item removido do carrinho." }, errors: [401, 403, 404],
  },
  {
    method: "post", path: "/pedidos/checkout", tag: "Pedidos", summary: "Finalizar checkout",
    description: "Cria o pedido com os itens e preços do carrinho. opcaoEnvioId é opcional; endereço exige CEP, rua e número. bairro, cidade e CPF são opcionais e recebem valores neutros quando ausentes.",
    bodySchema: "Checkout", bodyExample: { enderecoEntrega: { cep: "50000-000", rua: "Rua Principal", numero: "100" }, opcaoEnvioId: "economico" },
    roles: ["COMPRADOR"], status: 201, example: { pedidoId: "3001", status: "AGUARDANDO_PAGAMENTO", valorFrete: 18, valorTotal: 178 },
    errors: [400, 401, 403, 409],
  },
  {
    method: "get", path: "/comprador/pedidos", tag: "Pedidos", summary: "Listar pedidos do comprador",
    description: "Lista o histórico de pedidos do comprador autenticado.",
    roles: ["COMPRADOR"], example: { pedidos: [{ id: "3001", numeroSequencial: 1, status: "AGUARDANDO_PAGAMENTO", valorFrete: 18, valorTotal: 178, criadoEm: "2026-12-02T18:00:00.000Z", itens: [{ produtoId: "2001", nome: "Vaso de barro", imagemPrincipal: "/produtos/vaso.jpg", quantidade: 1, precoUnitario: 160 }] }] },
  },
  {
    method: "get", path: "/pedidos/{id}", tag: "Pedidos", summary: "Consultar detalhe de pedido",
    description: "Consulta o detalhe de um pedido pertencente ao comprador autenticado.",
    pathParameters: [pathId()], roles: ["COMPRADOR"], example: { id: "3001", status: "AGUARDANDO_PAGAMENTO", valorFrete: 18, valorTotal: 178, criadoEm: "2026-12-02T18:00:00.000Z", itens: [{ produtoId: "2001", nome: "Vaso de barro", imagemPrincipal: "/produtos/vaso.jpg", quantidade: 1, precoUnitario: 160 }], historico: [], codigoRastreio: null, enderecoEntrega: { logradouro: "Rua Principal, 100", bairro: "Centro", cidade: "Recife" } },
    errors: [401, 403, 404],
  },
  {
    method: "get", path: "/artesao/pedidos", tag: "Pedidos", summary: "Listar pedidos recebidos",
    description: "Lista os pedidos com itens da loja do artesão autenticado.",
    roles: ["ARTESAO"], example: { pedidosRecebidos: [{ id: "3001", criadoEm: "2026-12-02T18:00:00.000Z", statusProducao: "NOVO", comprador: { nome: "Joana", local: "Recife, PE" }, itens: [{ produtoId: "2001", nome: "Vaso", quantidade: 1, precoUnitario: 160 }], valorTotal: 160, proximaAcao: "ACEITAR", codigoRastreio: null }] },
  },
  {
    method: "put", path: "/artesao/pedidos/{id}/status", tag: "Pedidos", summary: "Atualizar status de produção",
    description: "Aceita statusProducao ou o alias status; aceita codigoRastreioCorreios ou codigoRastreio. ENVIADO exige código de rastreio. Pedidos com produtos de múltiplas lojas e pedidos em estado final retornam 409.",
    pathParameters: [pathId()], bodySchema: "OrderProductionStatus", bodyExample: { statusProducao: "ENVIADO", codigoRastreioCorreios: "AB123456789BR" },
    roles: ["ARTESAO"], example: { id: "3001", statusProducao: "ENVIADO", codigoRastreio: "AB123456789BR" }, errors: [400, 401, 403, 404, 409],
  },
  {
    method: "get", path: "/notificacoes", tag: "Notificações", summary: "Listar notificações do usuário",
    description: "Lista as notificações persistidas endereçadas ao usuário autenticado.",
    roles: ["qualquer usuário autenticado"], example: { notificacoes: [{ id: "7001", eventoId: "9001", pedidoId: "3001", destinatarioTipo: "COMPRADOR", canal: "IN_APP", assunto: "Pedido atualizado", mensagem: "Seu pedido foi enviado.", status: "ENVIADA", lida: false, enviadaEm: "2026-12-02T18:00:00.000Z" }] },
  },
  {
    method: "get", path: "/pedidos/{id}/notificacoes", tag: "Notificações", summary: "Listar notificações de pedido",
    description: "Lista notificações do pedido após verificar que o usuário autenticado é comprador ou artesão participante.",
    pathParameters: [pathId()], roles: ["participante autenticado do pedido"],
    example: { notificacoes: [{ id: "7001", eventoId: "9001", pedidoId: "3001", destinatarioTipo: "COMPRADOR", canal: "IN_APP", assunto: "Pedido atualizado", mensagem: "Seu pedido foi enviado.", status: "ENVIADA", lida: false, enviadaEm: "2026-12-02T18:00:00.000Z" }] },
    errors: [401, 403, 404],
  },
  {
    method: "post", path: "/pagamentos", tag: "Pagamentos", summary: "Processar pagamento",
    description: "Processa o pagamento sobre o total calculado no servidor. Idempotency-Key/X-Idempotency-Key ou idempotencyKey/eventoId no corpo são opcionais. Recusa/expiração retorna 402, cancela o pedido e libera a reserva.",
    bodySchema: "Payment", bodyDescription: "metodoPagamento aceita CARTAO_CREDITO, PIX ou BOLETO. Cartão exige tokenCartao; chaves de idempotência no corpo são opcionais.",
    bodyExample: { pedidoId: "3001", metodoPagamento: "PIX", tokenCartao: null },
    headerParameters: [
      query("Idempotency-Key", "Chave opcional para idempotência.", { type: "string" }),
      query("X-Idempotency-Key", "Alias opcional para a chave de idempotência.", { type: "string" }),
    ],
    roles: ["COMPRADOR"], example: { transacaoId: "4001", status: "APROVADO", statusPedido: "PAGO", dataPagamento: "2026-12-02T18:00:00.000Z", valorFrete: 18, valorTotal: 178 },
    errorExamples: {
      402: { transacaoId: "4002", status: "RECUSADO", statusPedido: "CANCELADO", dataPagamento: "2026-12-02T18:00:00.000Z", valorFrete: 18, valorTotal: 178, reservaLiberada: true, motivo: "Pagamento recusado pela operadora.", mensagem: "Pagamento recusado pela operadora." },
    },
    errors: [400, 401, 403, 404, 402, 409],
  },
  {
    method: "post", path: "/avaliacoes", tag: "Avaliações", summary: "Criar avaliação",
    description: "Cria avaliação de produto após compra elegível do comprador. Comentários suspeitos são enviados à moderação.",
    bodySchema: "ReviewCreate", bodyExample: { pedidoId: "3001", produtoId: "2001", nota: 5, comentario: "Peça muito bonita." },
    roles: ["COMPRADOR"], status: 201, example: { id: "5001", status: "PUBLICADO" }, errors: [400, 401, 403, 404, 409],
  },
  {
    method: "get", path: "/produtos/{id}/avaliacoes", tag: "Avaliações", summary: "Listar avaliações públicas do produto",
    description: "Retorna somente avaliações publicadas, com média e total recalculados.",
    pathParameters: [pathId()], example: { media: 5, total: 1, itens: [{ id: "5001", produtoId: "2001", autor: "Joana", nota: 5, comentario: "Peça muito bonita.", criadoEm: "2026-12-02T18:00:00.000Z", compraVerificada: true }] },
  },
  {
    method: "get", path: "/artesao/avaliacoes", tag: "Avaliações", summary: "Listar avaliações recebidas",
    description: "Lista as avaliações dos produtos da loja do artesão autenticado.",
    roles: ["ARTESAO"], example: { mediaNotas: 4.8, avaliacoes: [{ id: "5001", nota: 5, comentario: "Peça muito bonita." }] },
  },
  {
    method: "get", path: "/comprador/avaliacoes", tag: "Avaliações", summary: "Listar avaliações do comprador",
    description: "Lista avaliações feitas pelo comprador autenticado.",
    roles: ["COMPRADOR"], example: [{ id: "5001", pedidoId: "3001", produtoId: "2001", nota: 5, comentario: "Muito bonita", criadoEm: "2026-12-02T18:00:00.000Z", nomeProduto: "Vaso", imagemPrincipal: "/produtos/vaso.jpg" }],
  },
  {
    method: "get", path: "/admin/avaliacoes", tag: "Avaliações", summary: "Listar avaliações para moderação",
    description: "Lista avaliações para moderação; status é opcional e encaminhado à camada de serviço.",
    queryParameters: [query("status", "Filtra pelo status de avaliação.", { type: "string", enum: ["PUBLICADO", "EM_MODERACAO", "REMOVIDO"] })],
    roles: ["ADMINISTRADOR"], example: { total: 1, itens: [{ id: "5001", produto: { id: "2001", nome: "Vaso", imagemPrincipal: "/produtos/vaso.jpg" }, autor: "Joana", nota: 1, comentario: "Contato externo", criadoEm: "2026-12-02T18:00:00.000Z", motivo: "LINK_OU_CONTATO", sinalizadaEm: "2026-12-02T18:00:00.000Z", status: "EM_MODERACAO", moderadaEm: null }] },
    errors: [401, 403],
  },
  {
    method: "put", path: "/admin/avaliacoes/{id}/moderar", tag: "Avaliações", summary: "Moderar avaliação",
    pathParameters: [pathId()], bodySchema: "ReviewModeration", bodyExample: { acao: "REMOVER" },
    description: "Remove ou mantém a avaliação publicada.",
    roles: ["ADMINISTRADOR"], example: { id: "5001", status: "REMOVIDO" }, errors: [400, 401, 403, 404],
  },
  {
    method: "post", path: "/suporte/tickets", tag: "Suporte", summary: "Abrir ticket",
    description: "Abre uma solicitação de suporte para o usuário autenticado. pedidoId e prioridade são opcionais.",
    bodySchema: "TicketCreate", bodyExample: { assunto: "Dúvida sobre entrega", mensagem: "Qual o prazo estimado?", prioridade: "NORMAL" },
    roles: ["qualquer usuário autenticado"], status: 201, example: { ticketId: "8001", status: "TRIAGEM_INTELIGENTE" }, errors: [400, 401],
  },
  {
    method: "get", path: "/suporte/tickets", tag: "Suporte", summary: "Listar tickets próprios",
    roles: ["qualquer usuário autenticado"], description: "Lista os tickets do usuário autenticado.",
    example: { tickets: [{ ticketId: "8001", assunto: "Dúvida sobre entrega", status: "TRIAGEM_INTELIGENTE", prioridade: "NORMAL", criadoEm: "2026-12-02T18:00:00.000Z", mensagens: [] }] },
  },
  {
    method: "get", path: "/suporte/tickets/{id}", tag: "Suporte", summary: "Consultar ticket",
    pathParameters: [pathId("id", "Identificador do ticket.")], roles: ["proprietário autenticado"],
    description: "Consulta detalhe e mensagens; tickets de terceiros ou inexistentes retornam 404.",
    example: { ticketId: "8001", assunto: "Dúvida sobre entrega", status: "ABERTO", prioridade: "NORMAL", criadoEm: "2026-12-02T18:00:00.000Z", mensagens: [] },
    errors: [401, 404],
  },
  {
    method: "post", path: "/suporte/tickets/{id}/mensagens", tag: "Suporte", summary: "Adicionar mensagem ao ticket",
    pathParameters: [pathId("id", "Identificador do ticket.")], bodySchema: "TicketMessage", bodyExample: { texto: "Ainda preciso de ajuda." },
    roles: ["proprietário autenticado"], description: "Adiciona mensagem ao próprio ticket.",
    example: { ticketId: "8001", assunto: "Dúvida", status: "ABERTO", prioridade: "NORMAL", criadoEm: "2026-12-02T18:00:00.000Z", mensagens: [{ id: "8002", autor: "USUARIO", texto: "Ainda preciso de ajuda.", criadoEm: "2026-12-02T18:00:00.000Z", categoria: null, sugestoes: [] }] },
    errors: [400, 401, 404],
  },
  {
    method: "put", path: "/suporte/tickets/{id}/status", tag: "Suporte", summary: "Atualizar status do ticket",
    pathParameters: [pathId("id", "Identificador do ticket.")], bodySchema: "TicketStatus", bodyExample: { status: "RESOLVIDO" },
    roles: ["proprietário autenticado"], description: "Altera o status do próprio ticket.",
    example: { ticketId: "8001", assunto: "Dúvida", status: "RESOLVIDO", prioridade: "NORMAL", criadoEm: "2026-12-02T18:00:00.000Z", mensagens: [] },
    errors: [400, 401, 404],
  },
  {
    method: "get", path: "/artesao/painel/metricas", tag: "Painéis", summary: "Consultar métricas do artesão",
    roles: ["ARTESAO"], description: "Retorna vendas, pedidos, avaliações, produtos, série diária, alertas, pedidos e avaliações recentes. Visualizações são atualmente retornadas como zero.",
    example: { vendasMes: 8420, variacaoVendas: 18, pedidosPendentes: 2, pedidosNovos: 1, avaliacaoMedia: 4.8, totalAvaliacoes: 12, visualizacoes: 0, variacaoVisualizacoes: 0, produtosAtivos: 4, vendasPorDia: [{ dia: "2026-12-01", valor: 180 }], alertas: [], pedidosRecentes: [], avaliacoesRecentes: [] },
  },
  {
    method: "get", path: "/artesao/envio/configuracoes", tag: "Envios", summary: "Consultar configurações de envio",
    roles: ["ARTESAO"], description: "Retorna a configuração salva ou os valores padrão quando não há configuração.",
    example: { opcoes: [{ id: "economico", nome: "Origem Econômico", prazo: "6 a 8 dias úteis", ativa: true }], tiposEmbalagem: [], prazosPorRegiao: [] },
  },
  {
    method: "put", path: "/artesao/envio/configuracoes", tag: "Envios", summary: "Ativar opção de envio",
    bodySchema: "ShippingOption", bodyExample: { opcaoId: "expresso", ativa: true },
    roles: ["ARTESAO"], description: "Ativa ou desativa uma opção existente de envio.",
    example: { id: "expresso", ativa: true }, errors: [400, 401, 403, 404],
  },
  {
    method: "post", path: "/envios/cotacao", tag: "Envios", summary: "Calcular cotação de frete",
    description: "Calcula o valor pela tabela interna do backend; não consulta transportadora externa.",
    bodySchema: "ShippingQuote", bodyExample: { cep: "50000-000", pesoKg: 1.2, dimensoes: { altura: 30, largura: 22, profundidade: 22 } },
    example: { servico: { id: "economico", nome: "Origem Econômico", prazo: "6 a 8 dias úteis" }, valor: 24.8 },
    errors: [400, 500],
  },
  {
    method: "get", path: "/admin/painel/metricas", tag: "Painéis", summary: "Consultar métricas administrativas",
    roles: ["ADMINISTRADOR"], description: "Retorna contagens, volumes, filas de moderação e dados de usuários; não inclui credenciais.",
    example: { totalUsuarios: 10, totalArtesaos: 3, totalProdutos: 20, totalVendas: 5, volumeTransacionadoGlobal: 2400, validacoesPendentes: 2, denunciasPendentes: 1, ticketsSuporte: 2, ticketsUrgentes: 1, usuariosRecentes: [], usuariosCadastrados: [], artesaosCadastrados: [] },
  },
  {
    method: "get", path: "/admin/monitoramento/rede", tag: "Sistema", summary: "Consultar telemetria de rede e sistema",
    roles: ["ADMINISTRADOR"],
    description: "Retorna estados observados da API, PostgreSQL e módulo de IA, métricas do processo/SO, filas de eventos e até 30 resultados recentes de benchmark. O histórico é local à instância do backend.",
    example: {
      coletadoEm: "2026-12-03T16:00:00.000Z",
      servicos: {
        api: { status: "operacional" },
        postgres: { status: "operacional", erro: null },
        moduloIa: { status: "operacional", latenciaMs: 8.2, httpStatus: 200 },
      },
      sistema: {
        cpuSistemaPercentual: 12.4,
        intervaloCpuMs: 15000,
        memoria: { rssBytes: 120000000, heapUsadoBytes: 40000000, heapTotalBytes: 60000000, memoriaSistemaTotalBytes: 16000000000, memoriaSistemaLivreBytes: 6000000000, uptimeSegundos: 12000 },
      },
      filas: { eventosPedidoPendentes: 2, eventosPedidoProcessando: 1, eventosPedidoFalhos: 0 },
      historico: [],
    },
    errors: [401, 403, 500],
  },
  {
    method: "post", path: "/admin/monitoramento/rede/benchmarks", tag: "Sistema", summary: "Registrar resultado do benchmark de rede",
    description: "Registra um resumo agregado de benchmark HTTP no histórico em memória da instância. Métricas representam requisições HTTP, não captura de perda em camada IP.",
    bodySchema: "NetworkBenchmark",
    bodyExample: {
      medidoEm: "2026-12-03T16:00:00.000Z",
      cenario: "api",
      destino: "backend /health",
      totalRequisicoes: 100,
      requisicoesBemSucedidas: 100,
      requisicoesFalhas: 0,
      timeouts: 0,
      latenciaMs: { media: 6.2, minimo: 2.1, maximo: 17.4, p95: 12.5, p99: 17.4 },
      desvioPadraoMs: 3.1,
      jitterMs: 2.8,
      vazao: { requisicoesPorSegundo: 140, kilobytesPorSegundo: 72, bytesTransferidos: 52400 },
      perdaPercentual: 0,
    },
    example: {
      medidoEm: "2026-12-03T16:00:00.000Z",
      cenario: "api",
      destino: "backend /health",
      totalRequisicoes: 100,
      requisicoesBemSucedidas: 100,
      requisicoesFalhas: 0,
      timeouts: 0,
      latenciaMs: { media: 6.2, minimo: 2.1, maximo: 17.4, p95: 12.5, p99: 17.4 },
      desvioPadraoMs: 2.8,
      jitterMs: 2.8,
      vazao: { requisicoesPorSegundo: 140, kilobytesPorSegundo: 72, bytesTransferidos: 52400 },
      perdaPercentual: 0,
    },
    status: 201,
    roles: ["ADMINISTRADOR"],
    errors: [400, 401, 403],
  },
  {
    method: "get", path: "/admin/perfil", tag: "Painéis", summary: "Consultar perfil administrativo",
    roles: ["ADMINISTRADOR"], description: "Retorna nome, e-mail, função e telefone. A resposta real não inclui criadoEm.",
    example: { nome: "Equipe Origem", email: "admin@example.com", funcao: "Curadoria", telefone: "" }, errors: [401, 403, 404],
  },
  {
    method: "put", path: "/admin/perfil", tag: "Painéis", summary: "Atualizar perfil administrativo",
    bodySchema: "AdminProfileUpdate", bodyExample: { nome: "Equipe Origem", funcao: "Curadoria", telefone: "81999990000" },
    roles: ["ADMINISTRADOR"], description: "Atualiza nome e, quando enviados, função e telefone; o e-mail não é alterado.",
    example: { nome: "Equipe Origem", atualizadoEm: "2026-12-02T18:00:00.000Z" }, errors: [400, 401, 403],
  },
  {
    method: "put", path: "/admin/senha", tag: "Painéis", summary: "Alterar senha administrativa",
    bodySchema: "AdminPasswordUpdate", bodyExample: { senhaAtual: "senhaAtual", novaSenha: "senhaNovaSegura", confirmacao: "senhaNovaSegura" },
    roles: ["ADMINISTRADOR"], description: "Exige senha atual correta, senha nova com ao menos 8 caracteres e confirmação coincidente.",
    example: { mensagem: "Senha alterada. Use a nova senha no próximo acesso." }, errors: [400, 401, 403],
  },
  {
    method: "get", path: "/demo/saude", tag: "Demonstração Express", summary: "Verificar saúde da demonstração Express",
    description: "Rota da demonstração de concorrência implementada no backend Node/Express. Não é a API C# separada.",
    example: { mensagem: "API funcionando" },
  },
  {
    method: "get", path: "/demo/estoque", tag: "Demonstração Express", summary: "Consultar estoque de demonstração",
    description: "Retorna o estado em memória da demonstração Express.",
    example: { estoque: 1 },
  },
  {
    method: "post", path: "/demo/compras", tag: "Demonstração Express", summary: "Executar compra de demonstração",
    description: "Compra em memória do produto de demonstração e responde 200 em sucesso ou replay idempotente. Atenção: a implementação lança erros em handler async sem encaminhar a rejeição ao middleware do Express 4; erros de validação e conflito não têm resposta HTTP documentável atualmente. As rotas correspondentes da API C# são descritas separadamente no README da demonstração.",
    bodySchema: "DemoPurchase", bodyExample: { tentativaId: "8b5ee3de-8305-46ef-8cfa-1c5909c39c9d", usuario: "comprador-1", produtoId: "prd_201", quantidade: 1 },
    example: { mensagem: "Compra aprovada e notificacao enfileirada.", pedidoId: "ped_demo_8b5ee3de830546ef8cfa1c5909c39c9d", usuario: "comprador-1", estoque: 0 },
    errors: [], unhandledAsyncFailure: true,
  },
  {
    method: "get", path: "/demo/mensagens/{pedidoId}", tag: "Demonstração Express", summary: "Consultar mensagem da demonstração",
    pathParameters: [pathId("pedidoId", "ID do pedido da demonstração.")],
    description: "Consulta o estado em memória da mensagem associada ao pedido.",
    example: { pedidoId: "ped_demo_8b5ee3de830546ef8cfa1c5909c39c9d", estado: "PROCESSADA" },
    errors: [404],
  },
];

const successDescriptions: Record<number, string> = {
  200: "Operação concluída.",
  201: "Recurso criado.",
};
const errorExamples: Record<number, { mensagem: string }> = {
  400: { mensagem: "Dados inválidos." },
  401: { mensagem: "Token de autenticação inválido ou ausente." },
  402: { mensagem: "Pagamento recusado ou expirado." },
  403: { mensagem: "Acesso negado para este perfil ou recurso." },
  404: { mensagem: "Recurso não encontrado." },
  409: { mensagem: "Conflito de estado ou registro duplicado." },
  413: { mensagem: "Corpo da requisição grande demais." },
  429: { mensagem: "Muitas tentativas. Tente novamente mais tarde." },
  500: { mensagem: "Erro interno do servidor." },
  503: { mensagem: "Serviço temporariamente indisponível." },
};

function schemaForExample(value: unknown): Record<string, unknown> {
  if (value === null) return { description: "Pode ser nulo; o tipo concreto depende do recurso." };
  if (Array.isArray(value)) {
    return {
      type: "array",
      items: value.length ? schemaForExample(value[0]) : {},
    };
  }
  if (typeof value === "object") {
    const properties = Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        schemaForExample(item),
      ])
    );
    return {
      type: "object",
      properties,
    };
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? { type: "integer" } : { type: "number" };
  }
  return { type: typeof value };
}

function makeOperation(endpoint: Endpoint): Record<string, unknown> {
  const status = endpoint.status ?? 200;
  const parameters = [
    ...(endpoint.pathParameters ?? []).map((parameter) => ({
      ...parameter,
      in: "path",
      required: true,
    })),
    ...(endpoint.queryParameters ?? []).map((parameter) => ({
      ...parameter,
      in: "query",
      required: parameter.required ?? false,
    })),
    ...(endpoint.headerParameters ?? []).map((parameter) => ({
      ...parameter,
      in: "header",
      required: parameter.required ?? false,
    })),
  ];

  const responses: Record<string, unknown> = {
    [status]: {
      description: successDescriptions[status] ?? "Operação concluída.",
      content: {
        "application/json": {
          schema: schemaForExample(endpoint.example),
          example: endpoint.example,
        },
      },
    },
  };
  const errors = new Set(endpoint.errors ?? []);
  if (!endpoint.unhandledAsyncFailure) errors.add(500);
  if (endpoint.bodySchema) errors.add(413);
  if (endpoint.bodySchema && !endpoint.unhandledAsyncFailure) errors.add(400);
  if (endpoint.roles) errors.add(401);
  for (const code of errors) {
    const example = endpoint.errorExamples?.[code] ?? errorExamples[code];
    if (!example) continue;
    responses[String(code)] = {
      description: {
        400: "Requisição inválida, validação ou regra de negócio.",
        401: "Token ausente, inválido, expirado ou revogado.",
        402: "Pagamento recusado ou expirado.",
        403: "Usuário autenticado sem permissão para a operação ou recurso.",
        404: "Rota ou recurso não encontrado.",
        409: "Conflito de estado, estoque ou idempotência.",
        413: "Corpo JSON excede o limite de 10 MB.",
        429: "Limite de tentativas de login; ver cabeçalho Retry-After.",
        500: "Erro inesperado no servidor.",
        503: "Banco ou recurso temporariamente indisponível.",
      }[code],
      content: {
        "application/json": {
          schema: endpoint.errorExamples?.[code]
            ? schemaForExample(example)
            : { $ref: "#/components/schemas/Error" },
          example,
        },
      },
      ...(code === 429
        ? { headers: { "Retry-After": { description: "Segundos até permitir nova tentativa.", schema: { type: "integer" } } } }
        : {}),
    };
  }

  return {
    operationId: `${endpoint.method}_${endpoint.path.replace(/[{}\/]/g, "_").replace(/^_+|_+$/g, "")}`,
    tags: [endpoint.tag],
    summary: endpoint.summary,
    description: endpoint.description,
    ...(parameters.length ? { parameters } : {}),
    ...(endpoint.bodySchema
      ? {
          requestBody: {
            required: true,
            description: endpoint.bodyDescription ?? "Corpo JSON conforme o schema.",
            content: {
              "application/json": {
                schema: { $ref: `#/components/schemas/${endpoint.bodySchema}` },
                ...(endpoint.bodyExample ? { example: endpoint.bodyExample } : {}),
              },
            },
          },
        }
      : {}),
    responses,
    ...(endpoint.roles
      ? {
          security: [{ bearerAuth: [] }],
          "x-required-roles": endpoint.roles,
        }
      : {}),
    ...(endpoint.unhandledAsyncFailure
      ? {
          "x-known-issue": "A rejeição async não é encaminhada ao middleware de erros no Express 4.",
        }
      : {}),
    ...(endpoint.deprecated ? { deprecated: true } : {}),
  };
}

const paths: Record<string, Record<string, unknown>> = {};

function addEndpoint(endpoint: Endpoint, alias = false): void {
  const pathItem = paths[endpoint.path] ?? (paths[endpoint.path] = {});
  const operation = makeOperation(endpoint);
  if (alias) {
    operation["x-alias-of"] = endpoint.aliasOf;
    operation.deprecated = true;
  }
  pathItem[endpoint.method] = operation;
}

for (const endpoint of endpoints) addEndpoint(endpoint);

const aliases: Array<{ method: HttpMethod; path: string; source: string }> = [
  { method: "get", path: "/artesaos/artesao/perfil", source: "/artesao/perfil" },
  { method: "put", path: "/artesaos/artesao/perfil", source: "/artesao/perfil" },
  { method: "get", path: "/artesaos/{id}/perfil", source: "/artesao/{id}/perfil" },
  { method: "get", path: "/produtos/artesao/pecas", source: "/artesao/pecas" },
  { method: "put", path: "/produtos/artesao/pecas/{id}/estoque", source: "/artesao/pecas/{id}/estoque" },
  { method: "get", path: "/produtos/admin/produtos/pendentes", source: "/admin/produtos/pendentes" },
  { method: "put", path: "/produtos/admin/produtos/{id}/validacao", source: "/admin/produtos/{id}/validacao" },
  { method: "get", path: "/pedidos/notificacoes", source: "/notificacoes" },
  { method: "get", path: "/pedidos/comprador/pedidos", source: "/comprador/pedidos" },
  { method: "get", path: "/pedidos/artesao/pedidos", source: "/artesao/pedidos" },
  { method: "put", path: "/pedidos/artesao/pedidos/{id}/status", source: "/artesao/pedidos/{id}/status" },
  { method: "get", path: "/avaliacoes/artesao/avaliacoes", source: "/artesao/avaliacoes" },
  { method: "put", path: "/avaliacoes/admin/avaliacoes/{id}/moderar", source: "/admin/avaliacoes/{id}/moderar" },
  { method: "get", path: "/avaliacoes/admin/avaliacoes", source: "/admin/avaliacoes" },
  { method: "get", path: "/avaliacoes/produtos/{id}/avaliacoes", source: "/produtos/{id}/avaliacoes" },
  { method: "get", path: "/avaliacoes/comprador/avaliacoes", source: "/comprador/avaliacoes" },
  { method: "get", path: "/painel/artesao/painel/metricas", source: "/artesao/painel/metricas" },
  { method: "get", path: "/painel/artesao/envio/configuracoes", source: "/artesao/envio/configuracoes" },
  { method: "put", path: "/painel/artesao/envio/configuracoes", source: "/artesao/envio/configuracoes" },
  { method: "post", path: "/painel/envios/cotacao", source: "/envios/cotacao" },
  { method: "get", path: "/painel/admin/painel/metricas", source: "/admin/painel/metricas" },
  { method: "get", path: "/painel/admin/monitoramento/rede", source: "/admin/monitoramento/rede" },
  { method: "post", path: "/painel/admin/monitoramento/rede/benchmarks", source: "/admin/monitoramento/rede/benchmarks" },
  { method: "get", path: "/painel/admin/perfil", source: "/admin/perfil" },
  { method: "put", path: "/painel/admin/perfil", source: "/admin/perfil" },
  { method: "put", path: "/painel/admin/senha", source: "/admin/senha" },
];

for (const alias of aliases) {
  const original = endpoints.find(
    (endpoint) => endpoint.method === alias.method && endpoint.path === alias.source
  );
  if (!original) continue;
  addEndpoint(
    {
      ...original,
      path: alias.path,
      description: `Alias legado para ${alias.source}. ${original.description}`,
      aliasOf: alias.source,
    },
    true
  );
}

const generated = new OpenApiGeneratorV31(registry.definitions).generateComponents();
const generatedSchemas = generated.components?.schemas ?? {};

const openApiDocument: OpenAPIObject = {
  openapi: "3.1.0",
  info: {
    title: "API Origem",
    version: "1.0.0",
    description: [
      "Especificação da API Node.js/Express do marketplace Origem.",
      "IDs são serializados como strings. Erros usam { mensagem } e podem incluir erros[] para validação.",
      "A API C# de demonstração é independente e não faz parte deste documento.",
      "Os endpoints também estão disponíveis sob /api; aliases legados são marcados como deprecated.",
    ].join("\n\n"),
  },
  servers: [
    { url: "/", description: "Rotas canônicas na raiz do backend." },
    { url: "/api", description: "Alias prefixado das rotas da API." },
  ],
  tags: [
    { name: "Autenticação" },
    { name: "Sistema" },
    { name: "Catálogo" },
    { name: "Produtos" },
    { name: "Moderação de produtos" },
    { name: "Personalizações" },
    { name: "Perfis" },
    { name: "Carrinho" },
    { name: "Pedidos" },
    { name: "Notificações" },
    { name: "Pagamentos" },
    { name: "Avaliações" },
    { name: "Suporte" },
    { name: "Painéis" },
    { name: "Envios" },
    { name: "Demonstração Express" },
  ],
  paths: paths as OpenAPIObject["paths"],
  components: {
    schemas: {
      ...generatedSchemas,
      Error: {
        type: "object",
        description: "Formato padrão de erro. erros é incluído em validações de Zod.",
        properties: {
          mensagem: { type: "string", example: "Dados inválidos." },
          erros: {
            type: "array",
            items: {
              type: "object",
              properties: {
                campo: { type: "string", example: "nome" },
                mensagem: { type: "string", example: "Informe um nome válido." },
              },
              required: ["campo", "mensagem"],
            },
          },
        },
        required: ["mensagem"],
      },
    },
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Envie Authorization: Bearer <token>. Papéis e requisitos específicos aparecem em x-required-roles.",
      },
    },
  },
};

export const openapi = openApiDocument;

export function auditDocumentedOperations(): string[] {
  const documented = new Set<string>();
  for (const [path, item] of Object.entries(openapi.paths ?? {})) {
    for (const method of ["get", "post", "put", "delete"] as const) {
      if (item?.[method]) documented.add(`${method} ${path}`);
    }
  }

  const required = endpoints.map((endpoint) => `${endpoint.method} ${endpoint.path}`);
  return required.filter((route) => !documented.has(route));
}
