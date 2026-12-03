import { LojaDoUsuario } from "../negocio/aplicacao/portas";

/**
 * Vendas não lê a tabela de lojas: pergunta pela interface pública do contexto que cuida
 * das lojas (hoje, o lojaRepository; vira chamada ao serviço de Catálogo na projeção).
 */
export class LojaDoUsuarioViaCatalogo implements LojaDoUsuario {
  async lojaIdDoUsuario(usuarioId: string): Promise<string | null> {
    const { lojaRepository } = await import("../../repositories/loja.repository");
    const loja = await lojaRepository.buscarPorUsuarioId(usuarioId);
    return loja ? String(loja.id) : null;
  }
}
