import { Request, Response, NextFunction, Router } from "express";
import { autenticar, artesaoApenas } from "../middleware/auth";
import { artesaoService } from "../services/artesao.service";
import { ProdutosController } from "../controllers/produtos.controller";
import { schemaPerfil } from "../schemas/api.schemas";

const router = Router();
export const rotasDiretasArtesao = Router();
const produtosController = new ProdutosController();

const getMeuPerfil = async (req: Request, res: Response, next: NextFunction) => {
  try {
    return res.json(await artesaoService.buscarMeuPerfil(req.usuario!.id));
  } catch (err) {
    next(err);
  }
};

const putMeuPerfil = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const dados = schemaPerfil.parse(req.body);
    return res.json(await artesaoService.salvarMeuPerfil(req.usuario!.id, dados));
  } catch (err) {
    next(err);
  }
};

const getPerfilPublico = async (req: Request, res: Response, next: NextFunction) => {
  try {
    return res.json(await artesaoService.perfilPublico(req.params.id));
  } catch (err) {
    next(err);
  }
};

// Rotas sob /artesaos (ex: /artesaos/artesao/perfil)
router.get("/artesao/perfil", autenticar, artesaoApenas, getMeuPerfil);
router.put("/artesao/perfil", autenticar, artesaoApenas, putMeuPerfil);
router.get("/:id/perfil", getPerfilPublico);

// Rotas sob /artesao (ex: /artesao/perfil, como no ContratoDeAPI)
rotasDiretasArtesao.get("/perfil", autenticar, artesaoApenas, getMeuPerfil);
rotasDiretasArtesao.put("/perfil", autenticar, artesaoApenas, putMeuPerfil);
rotasDiretasArtesao.get("/:id/perfil", getPerfilPublico);
rotasDiretasArtesao.get("/pecas", autenticar, artesaoApenas, (req, res, next) =>
  produtosController.listarPeloArtesao(req, res).catch(next)
);
rotasDiretasArtesao.put("/pecas/:id/estoque", autenticar, artesaoApenas, (req, res, next) =>
  produtosController.atualizarEstoque(req, res).catch(next)
);

export default router;
