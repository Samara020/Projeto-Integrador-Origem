import { Router } from "express";
import { autenticar, compradorApenas, artesaoApenas, adminApenas } from "../middleware/auth";
import { AvaliacoesController } from "../controllers/avaliacoes.controller";
import { validarCorpo } from "../middleware/validacao";
import { schemaAcaoModeracao, schemaNovaAvaliacao } from "../schemas/api.schemas";

const router = Router();
const controller = new AvaliacoesController();

router.post("/", autenticar, compradorApenas, (req, res, next) => {
  schemaNovaAvaliacao.parse(req.body);
  return controller.criar(req, res).catch(next);
});

router.get("/artesao/avaliacoes", autenticar, artesaoApenas, (req, res, next) =>
  controller.listarPorArtesao(req, res).catch(next)
);

router.put(
  "/admin/avaliacoes/:id/moderar",
  autenticar,
  adminApenas,
  validarCorpo(schemaAcaoModeracao),
  (req, res, next) =>
    controller.moderar(req, res).catch(next)
);

router.get("/admin/avaliacoes", autenticar, adminApenas, (req, res, next) =>
  controller.listarParaModeracao(req, res).catch(next)
);

router.get(
  "/produtos/:id/avaliacoes",
  (req, res, next) => controller.listarPorProduto(req, res).catch(next)
);

router.get("/comprador/avaliacoes", autenticar, compradorApenas, (req, res, next) =>
  controller.listarPorComprador(req, res).catch(next)
);

export const rotasDiretasAvaliacoes = Router();

rotasDiretasAvaliacoes.get("/artesao/avaliacoes", autenticar, artesaoApenas, (req, res, next) =>
  controller.listarPorArtesao(req, res).catch(next)
);
rotasDiretasAvaliacoes.put(
  "/admin/avaliacoes/:id/moderar",
  autenticar,
  adminApenas,
  validarCorpo(schemaAcaoModeracao),
  (req, res, next) => controller.moderar(req, res).catch(next)
);
rotasDiretasAvaliacoes.get("/admin/avaliacoes", autenticar, adminApenas, (req, res, next) =>
  controller.listarParaModeracao(req, res).catch(next)
);
rotasDiretasAvaliacoes.get("/produtos/:id/avaliacoes", (req, res, next) =>
  controller.listarPorProduto(req, res).catch(next)
);
rotasDiretasAvaliacoes.get("/comprador/avaliacoes", autenticar, compradorApenas, (req, res, next) =>
  controller.listarPorComprador(req, res).catch(next)
);

export default router;