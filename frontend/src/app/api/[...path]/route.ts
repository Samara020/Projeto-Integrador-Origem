import { NextRequest } from "next/server";

function obterBackendBase(): string {
  return (
    process.env.API_BASE_URL ??
    process.env.BACKEND_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://127.0.0.1:4000"
  ).replace(/\/$/, "");
}

const CABECALHOS_IGNORADOS = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
]);

async function encaminhar(
  requisicao: NextRequest,
  contexto: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await contexto.params;
  const destino = new URL(`${obterBackendBase()}/${path.join("/")}`);
  requisicao.nextUrl.searchParams.forEach((valor, chave) => {
    destino.searchParams.append(chave, valor);
  });

  const cabecalhos = new Headers();
  requisicao.headers.forEach((valor, chave) => {
    if (!CABECALHOS_IGNORADOS.has(chave.toLowerCase())) {
      cabecalhos.set(chave, valor);
    }
  });

  const temCorpo =
    requisicao.method !== "GET" && requisicao.method !== "HEAD";
  const corpo = temCorpo ? await requisicao.arrayBuffer() : undefined;

  try {
    const resposta = await fetch(destino, {
      method: requisicao.method,
      headers: cabecalhos,
      body: corpo,
      redirect: "manual",
    });

    const respostaCabecalhos = new Headers();
    resposta.headers.forEach((valor, chave) => {
      const lower = chave.toLowerCase();
      if (
        lower !== "transfer-encoding" &&
        lower !== "content-encoding" &&
        lower !== "content-length"
      ) {
        respostaCabecalhos.append(chave, valor);
      }
    });

    return new Response(resposta.body, {
      status: resposta.status,
      statusText: resposta.statusText,
      headers: respostaCabecalhos,
    });
  } catch {
    return Response.json(
      { mensagem: "Backend temporariamente indisponível." },
      { status: 502 },
    );
  }
}

export const dynamic = "force-dynamic";

export const GET = encaminhar;
export const POST = encaminhar;
export const PUT = encaminhar;
export const PATCH = encaminhar;
export const DELETE = encaminhar;
export const OPTIONS = encaminhar;
