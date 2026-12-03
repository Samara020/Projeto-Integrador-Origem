import { describe, beforeEach, test, expect, jest } from "@jest/globals";

jest.mock("../src/repositories/pedido.repository", () => ({
  pedidoRepository: {
    buscarPorId: jest.fn(),
  },
}));

jest.mock("../src/repositories/pagamento.repository", () => ({
  pagamentoRepository: {
    registrarPagamento: jest.fn(),
  },
}));

jest.mock("../src/lib/prisma", () => ({
  __esModule: true,
  default: {
    $queryRawUnsafe: jest.fn(),
    $executeRawUnsafe: jest.fn(),
  },
}));

jest.mock("../src/repositories/usuario.repository", () => ({
  usuarioRepository: {
    buscarPorEmail: jest.fn(),
    atualizarSenha: jest.fn(),
    criarEmTransacao: jest.fn(),
  },
}));

jest.mock("../src/repositories/tentativa-login.repository", () => ({
  tentativaLoginRepository: {
    buscar: jest.fn(),
    registrarFalha: jest.fn(),
    limpar: jest.fn(),
  },
}));

jest.mock("../src/lib/revogacao-token", () => ({
  obterVersaoSessaoUsuario: jest.fn(async () => 1),
  invalidarSessoesUsuario: jest.fn(),
  revogarToken: jest.fn(),
  tokenFoiRevogado: jest.fn(async () => false),
}));

jest.mock("../src/lib/jwt", () => ({
  gerarToken: jest.fn(() => "token-jwt-mock"),
}));

import { pagamentoService } from "../src/services/pagamento.service";
import { authService } from "../src/services/auth.service";
import { pedidoRepository } from "../src/repositories/pedido.repository";
import { pagamentoRepository } from "../src/repositories/pagamento.repository";
import { usuarioRepository } from "../src/repositories/usuario.repository";
import { tentativaLoginRepository } from "../src/repositories/tentativa-login.repository";
import { obterVersaoSessaoUsuario } from "../src/lib/revogacao-token";
import { gerarToken } from "../src/lib/jwt";
import prisma from "../src/lib/prisma";
import { ErroApp } from "../src/middleware/error";

type MockFn = jest.Mock<(...args: any[]) => any>;
const asMock = (fn: unknown) => fn as MockFn;

describe("pagamentoService (unitário — RN33 e RN38)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const pedidoBase = {
    id: 10,
    usuarioId: 1,
    status: "AGUARDANDO_PAGAMENTO",
    valorFrete: 18,
    itens: [{ subtotal: 100 }],
  };

  test("aprova pagamento válido e retorna status HTTP 200", async () => {
    asMock(pedidoRepository.buscarPorId).mockResolvedValue(pedidoBase);
    asMock(pagamentoRepository.registrarPagamento).mockResolvedValue({
      pagamento: {
        id: 50,
        status: "APROVADO",
        valor: 118,
        data: new Date("2026-11-23T12:00:00Z"),
        motivo: null,
      },
      idempotente: false,
      statusPedido: "PAGO",
      reservaLiberada: false,
    });

    const resultado = await pagamentoService.processar("1", {
      pedidoId: "10",
      metodoPagamento: "PIX",
      tokenCartao: null,
    });

    expect(resultado.httpStatus).toBe(200);
    expect(resultado.corpo.status).toBe("APROVADO");
    expect(resultado.corpo.statusPedido).toBe("PAGO");
    expect(resultado.corpo.valorTotal).toBe(118);
    expect(pagamentoRepository.registrarPagamento).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "APROVADO",
        novoStatusPedido: "PAGO",
        liberarReserva: false,
      })
    );
  });

  test("RN33 · recusa pagamento com token recusado, cancela pedido e solicita liberação de reserva", async () => {
    asMock(pedidoRepository.buscarPorId).mockResolvedValue(pedidoBase);
    asMock(pagamentoRepository.registrarPagamento).mockResolvedValue({
      pagamento: {
        id: 51,
        status: "RECUSADO",
        valor: 118,
        data: new Date("2026-11-23T12:00:00Z"),
        motivo: "Saldo insuficiente",
      },
      idempotente: false,
      statusPedido: "CANCELADO",
      reservaLiberada: true,
    });

    const resultado = await pagamentoService.processar("1", {
      pedidoId: "10",
      metodoPagamento: "CARTAO_CREDITO",
      tokenCartao: "tok_recusado_saldo",
      motivoFalha: "Saldo insuficiente",
    });

    expect(resultado.httpStatus).toBe(402);
    expect(resultado.corpo.status).toBe("RECUSADO");
    expect(resultado.corpo.statusPedido).toBe("CANCELADO");
    expect(resultado.corpo.reservaLiberada).toBe(true);
    expect(resultado.corpo.mensagem).toBe("Saldo insuficiente");
    expect(pagamentoRepository.registrarPagamento).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "RECUSADO",
        novoStatusPedido: "CANCELADO",
        liberarReserva: true,
        motivo: "Saldo insuficiente",
      })
    );
  });

  test("RN33 · pagamento expirado solicita liberação de reserva e retorna 402", async () => {
    asMock(pedidoRepository.buscarPorId).mockResolvedValue(pedidoBase);
    asMock(pagamentoRepository.registrarPagamento).mockResolvedValue({
      pagamento: {
        id: 52,
        status: "EXPIRADO",
        valor: 118,
        data: new Date("2026-11-23T12:00:00Z"),
        motivo: "Prazo de pagamento expirado.",
      },
      idempotente: false,
      statusPedido: "CANCELADO",
      reservaLiberada: true,
    });

    const resultado = await pagamentoService.processar("1", {
      pedidoId: "10",
      metodoPagamento: "PIX",
      tokenCartao: null,
      resultado: "EXPIRADO",
    });

    expect(resultado.httpStatus).toBe(402);
    expect(resultado.corpo.status).toBe("EXPIRADO");
    expect(resultado.corpo.reservaLiberada).toBe(true);
  });

  test("RN38 · encaminha chave de idempotência mesmo com pedido já PAGO para permitir replay seguro", async () => {
    asMock(pedidoRepository.buscarPorId).mockResolvedValue({
      ...pedidoBase,
      status: "PAGO",
    });
    asMock(pagamentoRepository.registrarPagamento).mockResolvedValue({
      pagamento: {
        id: 50,
        status: "APROVADO",
        valor: 118,
        data: new Date("2026-11-23T12:00:00Z"),
        motivo: null,
      },
      idempotente: true,
      statusPedido: "PAGO",
      reservaLiberada: false,
    });

    const resultado = await pagamentoService.processar("1", {
      pedidoId: "10",
      metodoPagamento: "PIX",
      tokenCartao: null,
      idempotencyKey: "evt-pag-001",
    });

    expect(resultado.httpStatus).toBe(200);
    expect(resultado.corpo.idempotente).toBe(true);
    expect(resultado.corpo.idempotencyKey).toBe("evt-pag-001");
    expect(resultado.corpo.transacaoId).toBe(50);
  });

  test("rejeita pedido já pago com 400 quando não há chave de idempotência", async () => {
    asMock(pedidoRepository.buscarPorId).mockResolvedValue({
      ...pedidoBase,
      status: "PAGO",
    });

    await expect(
      pagamentoService.processar("1", {
        pedidoId: "10",
        metodoPagamento: "PIX",
        tokenCartao: null,
      })
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("authService.login (unitário — TC11 limite de tentativas)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("bloqueia imediatamente com 429 e Retry-After quando conta está em janela de bloqueio", async () => {
    const futuro = new Date(Date.now() + 5 * 60 * 1000);
    asMock(tentativaLoginRepository.buscar).mockResolvedValue({
      email: "bloqueado@teste.com",
      tentativas: 5,
      bloqueadoAte: futuro,
    });

    let erroCapturado: unknown;
    try {
      await authService.login({ email: "bloqueado@teste.com", senha: "qualquer-senha" });
    } catch (erro) {
      erroCapturado = erro;
    }

    expect(erroCapturado).toBeInstanceOf(ErroApp);
    expect((erroCapturado as ErroApp).status).toBe(429);
    expect((erroCapturado as ErroApp).retryAfterSegundos).toBeGreaterThan(0);
    expect(usuarioRepository.buscarPorEmail).not.toHaveBeenCalled();
  });

  test("registra falha em tentativa com senha incorreta e responde 401", async () => {
    asMock(tentativaLoginRepository.buscar).mockResolvedValue(null);
    asMock(usuarioRepository.buscarPorEmail).mockResolvedValue({
      id: 7,
      nome: "Maria",
      email: "maria@teste.com",
      senha: "senha-correta",
      usuarioTipo: "COMPRADOR",
    });

    await expect(
      authService.login({ email: "maria@teste.com", senha: "errada" })
    ).rejects.toMatchObject({ status: 401 });

    expect(tentativaLoginRepository.registrarFalha).toHaveBeenCalledWith("maria@teste.com", 5, 15);
    expect(tentativaLoginRepository.limpar).not.toHaveBeenCalled();
  });

  test("limpa histórico de tentativas após login válido", async () => {
    asMock(tentativaLoginRepository.buscar).mockResolvedValue({
      email: "maria@teste.com",
      tentativas: 3,
      bloqueadoAte: null,
    });
    asMock(usuarioRepository.buscarPorEmail).mockResolvedValue({
      id: 7,
      nome: "Maria",
      email: "maria@teste.com",
      senha: "senha-correta",
      usuarioTipo: "COMPRADOR",
    });

    const res = await authService.login({ email: "maria@teste.com", senha: "senha-correta" });

    expect(res.token).toBe("token-jwt-mock");
    expect(tentativaLoginRepository.limpar).toHaveBeenCalledWith("maria@teste.com");
  });

  test("permite login após expiração do bloqueio temporário", async () => {
    const passado = new Date(Date.now() - 60 * 1000);
    asMock(tentativaLoginRepository.buscar).mockResolvedValue({
      email: "maria@teste.com",
      tentativas: 5,
      bloqueadoAte: passado,
    });
    asMock(usuarioRepository.buscarPorEmail).mockResolvedValue({
      id: 7,
      nome: "Maria",
      email: "maria@teste.com",
      senha: "senha-correta",
      usuarioTipo: "COMPRADOR",
    });

    const res = await authService.login({ email: "maria@teste.com", senha: "senha-correta" });

    expect(res.token).toBe("token-jwt-mock");
    expect(tentativaLoginRepository.limpar).toHaveBeenCalledWith("maria@teste.com");
  });
});

describe("authService.cadastrar (unitário — atomicidade contra inserção parcial)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    asMock(obterVersaoSessaoUsuario).mockResolvedValue(1);
    asMock(gerarToken).mockReturnValue("token-jwt-mock");
  });

  test("propaga erro quando obterVersaoSessaoUsuario falha dentro da transação de criação", async () => {
    asMock(usuarioRepository.buscarPorEmail).mockResolvedValue(null);
    const txFake = { $queryRawUnsafe: jest.fn() };
    asMock(usuarioRepository.criarEmTransacao).mockImplementation(async (dados, aposCriar) =>
      aposCriar(
        {
          id: 99,
          nome: dados.nome,
          email: dados.email,
          senha: dados.senha,
          usuarioTipo: dados.papel,
          telefone: null,
          funcao: null,
        },
        txFake
      )
    );
    asMock(obterVersaoSessaoUsuario).mockRejectedValueOnce(new Error("erro na sessao"));

    await expect(
      authService.cadastrar({
        nome: "Joana Teste",
        email: "joana@teste.com",
        senha: "senha-segura-123",
        papel: "COMPRADOR",
      })
    ).rejects.toThrow("erro na sessao");

    expect(usuarioRepository.criarEmTransacao).toHaveBeenCalledTimes(1);
    expect(obterVersaoSessaoUsuario).toHaveBeenCalledWith("99", txFake);
    expect(gerarToken).not.toHaveBeenCalled();
  });

  test("propaga erro quando gerarToken falha dentro da transação de criação", async () => {
    asMock(usuarioRepository.buscarPorEmail).mockResolvedValue(null);
    const txFake = { $queryRawUnsafe: jest.fn() };
    asMock(usuarioRepository.criarEmTransacao).mockImplementation(async (dados, aposCriar) =>
      aposCriar(
        {
          id: 100,
          nome: dados.nome,
          email: dados.email,
          senha: dados.senha,
          usuarioTipo: dados.papel,
          telefone: null,
          funcao: null,
        },
        txFake
      )
    );
    asMock(gerarToken).mockImplementationOnce(() => {
      throw new Error("expiresIn invalido");
    });

    await expect(
      authService.cadastrar({
        nome: "Carlos Teste",
        email: "carlos@teste.com",
        senha: "senha-segura-123",
        papel: "COMPRADOR",
      })
    ).rejects.toThrow("expiresIn invalido");

    expect(usuarioRepository.criarEmTransacao).toHaveBeenCalledTimes(1);
  });
});

describe("revogacao-token (unitário — sem DDL em runtime quando schema já existe)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("não executa CREATE TABLE nem ALTER TABLE quando tabelas e coluna já existem no catálogo", async () => {
    const revogacaoReal = jest.requireActual<typeof import("../src/lib/revogacao-token")>(
      "../src/lib/revogacao-token"
    );
    revogacaoReal.resetarCacheTabelasRevogacao();

    asMock(prisma.$queryRawUnsafe)
      .mockResolvedValueOnce([
        {
          tokens_existe: true,
          sessoes_existe: true,
          coluna_versao_existe: true,
        },
      ])
      .mockResolvedValueOnce([{ versao_sessao: 4 }]);

    const versao = await revogacaoReal.obterVersaoSessaoUsuario("42");

    expect(versao).toBe(4);
    expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
  });

  test("cria tabelas apenas quando ausentes no catálogo", async () => {
    const revogacaoReal = jest.requireActual<typeof import("../src/lib/revogacao-token")>(
      "../src/lib/revogacao-token"
    );
    revogacaoReal.resetarCacheTabelasRevogacao();

    asMock(prisma.$queryRawUnsafe)
      .mockResolvedValueOnce([
        {
          tokens_existe: false,
          sessoes_existe: false,
          coluna_versao_existe: false,
        },
      ])
      .mockResolvedValueOnce([]);
    asMock(prisma.$executeRawUnsafe).mockResolvedValue(0);

    const versao = await revogacaoReal.obterVersaoSessaoUsuario("42");

    expect(versao).toBe(1);
    expect(prisma.$executeRawUnsafe).toHaveBeenCalledTimes(2);
  });
});

describe("jwt (unitário — normalização de JWT_EXPIRES_IN)", () => {
  test("usa fallback 7d quando JWT_EXPIRES_IN está vazio ou contém apenas espaços", () => {
    const segredoOriginal = process.env.JWT_SECRET;
    const expiresOriginal = process.env.JWT_EXPIRES_IN;
    process.env.JWT_SECRET = segredoOriginal || "segredo-unitario-card23";
    process.env.JWT_EXPIRES_IN = "   ";

    try {
      const jwtReal = jest.requireActual<typeof import("../src/lib/jwt")>("../src/lib/jwt");
      const token = jwtReal.gerarToken({
        id: "42",
        email: "comprador@origem.dev",
        papel: "COMPRADOR",
        sv: 1,
      });
      const decodido = jwtReal.verificarToken(token);
      expect(decodido.id).toBe("42");
      expect(decodido.papel).toBe("COMPRADOR");
      expect(decodido.sv).toBe(1);
    } finally {
      if (segredoOriginal === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = segredoOriginal;

      if (expiresOriginal === undefined) delete process.env.JWT_EXPIRES_IN;
      else process.env.JWT_EXPIRES_IN = expiresOriginal;
    }
  });
});
