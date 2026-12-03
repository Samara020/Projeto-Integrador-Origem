import { ValorInvalido } from "./erros";

/** Objeto de valor: quantia em reais guardada em centavos para não acumular erro de ponto flutuante. */
export class Dinheiro {
  private constructor(readonly centavos: number) {
    Object.freeze(this);
  }

  static deReais(valor: number | string): Dinheiro {
    const numero = Number(valor);
    if (!Number.isFinite(numero)) throw new ValorInvalido("Valor em dinheiro invalido.");
    if (numero < 0) throw new ValorInvalido("Valor em dinheiro nao pode ser negativo.");
    return new Dinheiro(Math.round(numero * 100));
  }

  static zero(): Dinheiro {
    return new Dinheiro(0);
  }

  somar(outro: Dinheiro): Dinheiro {
    return new Dinheiro(this.centavos + outro.centavos);
  }

  multiplicar(fator: number): Dinheiro {
    if (!Number.isInteger(fator) || fator < 0) {
      throw new ValorInvalido("Fator de multiplicacao invalido.");
    }
    return new Dinheiro(this.centavos * fator);
  }

  igual(outro: Dinheiro): boolean {
    return this.centavos === outro.centavos;
  }

  emReais(): number {
    return this.centavos / 100;
  }
}
