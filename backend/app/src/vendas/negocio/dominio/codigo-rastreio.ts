import { CodigoRastreioObrigatorio, ValorInvalido } from "./erros";

/** Objeto de valor: código de rastreio da transportadora (ex.: BR123456789). */
export class CodigoRastreio {
  private constructor(readonly valor: string) {
    Object.freeze(this);
  }

  static de(valor: string | null | undefined): CodigoRastreio {
    const limpo = (valor ?? "").trim();
    if (!limpo) throw new CodigoRastreioObrigatorio();
    if (limpo.length > 50) throw new ValorInvalido("Codigo de rastreio muito longo.");
    return new CodigoRastreio(limpo);
  }

  toString(): string {
    return this.valor;
  }
}
