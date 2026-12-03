import { ValorInvalido } from "./erros";

/** Objeto de valor: quantidade de um item, sempre inteira e positiva. */
export class Quantidade {
  private constructor(readonly valor: number) {
    Object.freeze(this);
  }

  static de(valor: number): Quantidade {
    if (!Number.isInteger(valor) || valor < 1) {
      throw new ValorInvalido("A quantidade precisa ser um numero inteiro maior que zero.");
    }
    return new Quantidade(valor);
  }
}
