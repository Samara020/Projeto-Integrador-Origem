import "dotenv/config";

const urlTeste = process.env.DATABASE_URL_TEST;

if (!urlTeste) {
  throw new Error(
    "DATABASE_URL_TEST nao definido. Configure um banco exclusivo de testes."
  );
}

function identificarBanco(valor: string) {
  const url = new URL(valor);

  return {
    host: url.hostname.toLowerCase(),
    porta: url.port || "5432",
    banco: decodeURIComponent(url.pathname.slice(1)),
  };
}

const bancoTeste = identificarBanco(urlTeste);

if (
  !bancoTeste.banco ||
  bancoTeste.banco.toLowerCase() === "origem_db" ||
  ["postgres", "template0", "template1"].includes(
    bancoTeste.banco.toLowerCase()
  )
) {
  throw new Error(
    "Execucao bloqueada: DATABASE_URL_TEST deve apontar para um banco exclusivo de testes."
  );
}

const urlPrincipal = process.env.DATABASE_URL;

if (urlPrincipal) {
  const bancoPrincipal = identificarBanco(urlPrincipal);

  if (bancoTeste.banco === bancoPrincipal.banco) {
    throw new Error(
      "DATABASE_URL_TEST nao pode utilizar o mesmo nome do banco principal."
    );
  }
}

process.env.DATABASE_URL = urlTeste;
process.env.DIRECT_URL = urlTeste;
process.env.NODE_ENV = "test";
process.env.ORIGEM_TEST_SERVER = "0";
