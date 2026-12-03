import * as bcrypt from "bcryptjs";
import { sign, verify, type JwtPayload } from "jsonwebtoken";
import { enviarEmail } from "../lib/email";
import { gerarToken } from "../lib/jwt";
import {
  invalidarSessoesUsuario,
  obterVersaoSessaoUsuario,
  revogarToken,
  tokenFoiRevogado,
  type ClienteSql,
} from "../lib/revogacao-token";
import { ErroApp } from "../middleware/error";
import { recuperacaoRepository } from "../repositories/recuperacao.repository";
import { tentativaLoginRepository } from "../repositories/tentativa-login.repository";
import { usuarioRepository } from "../repositories/usuario.repository";

const RODADAS_HASH = 12;
const PAPEIS_VALIDOS = ["COMPRADOR", "ARTESAO", "ADMINISTRADOR"];
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_TENTATIVAS_LOGIN = Number(process.env.LOGIN_MAX_TENTATIVAS) || 5;
const BLOQUEIO_LOGIN_MINUTOS = Number(process.env.LOGIN_BLOQUEIO_MINUTOS) || 15;
const CODIGO_CONVITE_ADMIN = "origem-admin-2026";
const HASH_BCRYPT = /^\$2[aby]\$\d{2}\$/;

function obterSegredoJwt(): string {
  const segredo = process.env.JWT_SECRET;
  if (!segredo) {
    throw new Error("JWT_SECRET nao definido no .env");
  }
  return segredo;
}

type UsuarioSessao = {
  id: string | number | bigint;
  nome: string;
  email: string;
  usuarioTipo: string;
};

/**
 * Emite o token de acesso com a versão de sessão atual (`sv`), para que uma
 * troca de senha posterior invalide este token. Usado no cadastro e no login.
 */
async function emitirSessao(usuario: UsuarioSessao, cliente?: ClienteSql) {
  const sv = await obterVersaoSessaoUsuario(String(usuario.id), cliente);
  const token = gerarToken({
    id: String(usuario.id),
    email: usuario.email,
    papel: usuario.usuarioTipo,
    sv,
  });

  return {
    token,
    tipo: "Bearer",
    usuario: {
      id: usuario.id,
      nome: usuario.nome,
      papel: usuario.usuarioTipo,
    },
  };
}

/** Conta a falha e bloqueia o e-mail após o número máximo de tentativas. */
function registrarFalhaLogin(emailNormalizado: string) {
  return tentativaLoginRepository.registrarFalha(
    emailNormalizado,
    MAX_TENTATIVAS_LOGIN,
    BLOQUEIO_LOGIN_MINUTOS
  );
}

export const authService = {
  async cadastrar(dados: {
    nome: string;
    email: string;
    senha: string;
    papel: string;
    codigoConvite?: string;
  }) {
    if (!dados || typeof dados !== "object") {
      throw new ErroApp(400, "Dados inválidos.");
    }
    if (typeof dados.nome !== "string" || dados.nome.trim().length < 2) {
      throw new ErroApp(400, "Informe um nome válido com pelo menos 2 caracteres.");
    }
    if (typeof dados.email !== "string" || !EMAIL_VALIDO.test(dados.email.trim())) {
      throw new ErroApp(400, "Informe um endereço de e-mail válido.");
    }
    if (typeof dados.senha !== "string" || dados.senha.length < 8) {
      throw new ErroApp(400, "A senha precisa ter pelo menos 8 caracteres.");
    }
    if (typeof dados.papel !== "string" || !PAPEIS_VALIDOS.includes(dados.papel)) {
      throw new ErroApp(400, "Papel inválido.");
    }

    const emailNormalizado = dados.email.trim().toLowerCase();
    const existe = await usuarioRepository.buscarPorEmail(emailNormalizado);

    if (existe) {
      throw new ErroApp(400, "Já existe uma conta com esse e-mail.");
    }

    if (dados.papel === "ADMINISTRADOR") {
      const codigo = typeof dados.codigoConvite === "string" ? dados.codigoConvite.trim().toLowerCase() : "";
      if (!codigo || codigo !== CODIGO_CONVITE_ADMIN) {
        throw new ErroApp(403, "Código de convite inválido.");
      }
    }

    const senhaHash = await bcrypt.hash(dados.senha, RODADAS_HASH);

    return usuarioRepository.criarEmTransacao(
      {
        nome: dados.nome.trim(),
        email: emailNormalizado,
        senha: senhaHash,
        papel: dados.papel,
      },
      async (usuario, tx) => ({
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        papel: usuario.usuarioTipo,
        criadoEm: new Date().toISOString(),
        ...(await emitirSessao(usuario, tx)),
      })
    );
  },

  async login(dados: { email: string; senha: string }) {
    if (!dados || typeof dados.email !== "string" || typeof dados.senha !== "string") {
      throw new ErroApp(400, "Informe e-mail e senha.");
    }

    const emailNormalizado = dados.email.trim().toLowerCase();
    const registroTentativa = await tentativaLoginRepository.buscar(emailNormalizado);
    if (registroTentativa?.bloqueadoAte && registroTentativa.bloqueadoAte > new Date()) {
      const segundosRestantes = Math.max(
        1,
        Math.ceil((registroTentativa.bloqueadoAte.getTime() - Date.now()) / 1000)
      );
      throw new ErroApp(
        429,
        "Muitas tentativas de login inválidas. Conta temporariamente bloqueada; tente novamente em alguns minutos.",
        segundosRestantes
      );
    }

    const usuario = await usuarioRepository.buscarPorEmail(emailNormalizado);

    if (!usuario) {
      await registrarFalhaLogin(emailNormalizado);
      throw new ErroApp(401, "E-mail ou senha incorretos.");
    }

    // Contas antigas ainda podem ter senha em texto puro; elas são migradas para bcrypt abaixo.
    const ehHashBcrypt = HASH_BCRYPT.test(usuario.senha);
    const senhaValida = ehHashBcrypt
      ? await bcrypt.compare(dados.senha, usuario.senha)
      : dados.senha === usuario.senha;

    if (!senhaValida) {
      await registrarFalhaLogin(emailNormalizado);
      throw new ErroApp(401, "E-mail ou senha incorretos.");
    }

    await tentativaLoginRepository.limpar(emailNormalizado);

    if (!ehHashBcrypt) {
      const novoHash = await bcrypt.hash(dados.senha, RODADAS_HASH);
      await usuarioRepository.atualizarSenha(usuario.id, novoHash);
    }

    return emitirSessao(usuario);
  },

  async recuperarSenha(dados: { email: string }) {
    if (!dados || typeof dados.email !== "string" || !EMAIL_VALIDO.test(dados.email.trim())) {
      throw new ErroApp(400, "Informe um endereço de e-mail válido.");
    }
    const emailNormalizado = dados.email.trim().toLowerCase();
    const usuario = await usuarioRepository.buscarPorEmail(emailNormalizado);
    // Só o servidor descartável de teste devolve o token no corpo (docs/ContratoDeAPI.md).
    // Rodar sob o Jest não basta: o teste de regressão de segurança exige o corpo sem segredo.
    const servidorTesteIsolado =
      process.env.NODE_ENV === "test" && process.env.ORIGEM_TEST_SERVER === "1";

    let tokenRecuperacao: string | undefined;
    if (usuario) {
      tokenRecuperacao = sign(
        {
          id: String(usuario.id),
          email: usuario.email,
          proposito: "REDEFINICAO_SENHA",
        },
        Buffer.from(obterSegredoJwt()),
        { expiresIn: "15m" }
      );

      const baseFrontend = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
      const linkRedefinicao = `${baseFrontend}/recuperar-senha?token=${encodeURIComponent(tokenRecuperacao)}`;

      await enviarEmail({
        para: usuario.email,
        assunto: "Origem — Redefinição de senha",
        texto: [
          `Olá, ${usuario.nome}.`,
          "",
          "Recebemos uma solicitação para redefinir a senha da sua conta na plataforma Origem.",
          `Use o link abaixo (válido por 15 minutos):`,
          linkRedefinicao,
          "",
          `Ou informe o código de recuperação: ${tokenRecuperacao}`,
        ].join("\n"),
      });
    }

    return {
      mensagem: "Se o e-mail estiver cadastrado, enviamos as instruções para redefinição de senha.",
      ...(servidorTesteIsolado && tokenRecuperacao
        ? { token: tokenRecuperacao, tokenRecuperacao }
        : {}),
    };
  },

  async redefinirSenha(dados: { token: string; novaSenha: string }) {
    if (!dados || typeof dados.token !== "string" || !dados.token.trim()) {
      throw new ErroApp(400, "Informe o token de redefinição de senha.");
    }
    if (typeof dados.novaSenha !== "string" || dados.novaSenha.length < 8) {
      throw new ErroApp(400, "A nova senha precisa ter pelo menos 8 caracteres.");
    }

    const token = dados.token.trim();

    if (token.split(".").length !== 3) {
      const senhaHash = await bcrypt.hash(dados.novaSenha, RODADAS_HASH);
      const usuarioId = await recuperacaoRepository.consumir(token, senhaHash);
      await invalidarSessoesUsuario(String(usuarioId));
      return {
        mensagem: "Senha redefinida com sucesso.",
      };
    }

    if (await tokenFoiRevogado(token)) {
      throw new ErroApp(401, "Token de redefinição já utilizado ou expirado.");
    }

    let decodido: JwtPayload;
    try {
      const verificado = verify(token, Buffer.from(obterSegredoJwt()));
      if (!verificado || typeof verificado !== "object") {
        throw new ErroApp(401, "Token de redefinição inválido.");
      }
      decodido = verificado as JwtPayload;
    } catch {
      throw new ErroApp(401, "Token de redefinição inválido ou expirado.");
    }

    if (
      decodido.proposito !== "REDEFINICAO_SENHA" ||
      typeof decodido.id !== "string" ||
      !decodido.id.trim()
    ) {
      throw new ErroApp(401, "Token de redefinição inválido.");
    }

    const usuario = await usuarioRepository.buscarPorId(decodido.id);
    if (!usuario) {
      throw new ErroApp(404, "Usuário não encontrado.");
    }

    const senhaHash = await bcrypt.hash(dados.novaSenha, RODADAS_HASH);
    await usuarioRepository.atualizarSenha(usuario.id, senhaHash);
    await revogarToken(token, decodido.exp);
    await invalidarSessoesUsuario(String(usuario.id));

    return {
      mensagem: "Senha redefinida com sucesso.",
    };
  },
};