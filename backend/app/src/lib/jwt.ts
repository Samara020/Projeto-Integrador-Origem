import { sign, verify, type JwtPayload } from "jsonwebtoken";
import { ErroApp } from "../middleware/error";

const SEGREDO = process.env.JWT_SECRET;
if (!SEGREDO) {
  throw new Error("JWT_SECRET nao definido no .env");
}

const PAPEIS_VALIDOS = ["COMPRADOR", "ARTESAO", "ADMINISTRADOR"];

export const gerarToken = (payload: { id: string; email?: string; papel: string; sv?: number }): string => {
  const sv =
    typeof payload.sv === "number" && Number.isInteger(payload.sv) && payload.sv >= 1
      ? payload.sv
      : 1;
  const expiracao = process.env.JWT_EXPIRES_IN?.trim() || "7d";
  return sign(
    { ...payload, sv },
    Buffer.from(SEGREDO),
    { expiresIn: expiracao } as Parameters<typeof sign>[2]
  );
};

export const verificarToken = (token: string) => {
  const decodido = verify(token, Buffer.from(SEGREDO));
  const payload = decodido as JwtPayload & {
    id?: unknown;
    email?: string;
    papel?: unknown;
    sv?: unknown;
  };
  if (
    !decodido ||
    typeof decodido !== "object" ||
    typeof payload.id !== "string" ||
    !payload.id.trim() ||
    typeof payload.papel !== "string" ||
    !PAPEIS_VALIDOS.includes(payload.papel) ||
    typeof payload.sv !== "number" ||
    !Number.isInteger(payload.sv) ||
    payload.sv < 1
  ) {
    throw new ErroApp(401, "Token de autenticação inválido.");
  }

  return {
    ...payload,
    id: payload.id,
    papel: payload.papel,
    iat: typeof payload.iat === "number" ? payload.iat : undefined,
    sv: payload.sv,
  };
};