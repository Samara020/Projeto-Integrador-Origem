import { Router } from "express";
import { autenticar, artesaoApenas, adminApenas, compradorApenas } from "../middleware/auth";
import { validarCorpo } from "../middleware/validacao";
import { personalizacaoService } from "../services/personalizacao.service";
import { ProdutosController } from "../controllers/produtos.controller";
import { validarImagens } from "../lib/imagens";
import { ErroApp } from "../middleware/error";
import { schemaPersonalizacao, schemaProduto } from "../schemas/api.schemas";

const router = Router();
const controller = new ProdutosController();

router.get("/", (req, res, next) => controller.listar(req, res).catch(next));
router.get("/comparar", (req, res, next) => controller.comparar(req, res).catch(next));
router.get("/recomendacoes", (req, res, next) => controller.recomendados(req, res).catch(next));
router.get("/:id", (req, res, next) => controller.buscarPorId(req, res).catch(next));

router.post("/", autenticar, artesaoApenas, validarCorpo(schemaProduto), (req, res, next) => {
  return controller.criar(req, res).catch(next);
});

router.put(
  "/:id",
  autenticar,
  artesaoApenas,
  validarCorpo(schemaProduto.partial()),
  (req, res, next) => {
    // Additional imagem validation if present
    if (req.body?.imagens !== undefined) {
      const erro = validarImagens(req.body.imagens);
      if (erro) throw new ErroApp(400, erro);
    }
    return controller.atualizar(req, res).catch(next);
  })
router.delete("/:id", autenticar, artesaoApenas, (req, res, next) =>
  controller.inativar(req, res).catch(next)
);

router.get("/artesao/pecas", autenticar, artesaoApenas, (req, res, next) =>
  controller.listarPeloArtesao(req, res).catch(next)
);

router.put(
  "/artesao/pecas/:id/estoque",
  autenticar,
  artesaoApenas,
  (req, res, next) => controller.atualizarEstoque(req, res).catch(next)
);

// Validação administrativa reaproveitada em dois prefixos:
// - legado: /produtos/admin/produtos/... (mantido)
// - contrato: /admin/produtos/... (montado em routes/index.ts)
export const validacaoAdminRouter = Router();

validacaoAdminRouter.get(
  "/pendentes",
  autenticar,
  adminApenas,
  (req, res, next) => controller.listarPendentes(req, res).catch(next)
);

validacaoAdminRouter.put(
  "/:id/validacao",
  autenticar,
  adminApenas,
  (req, res, next) => controller.validar(req, res).catch(next)
);

router.use("/admin/produtos", validacaoAdminRouter);

router.post("/:id/personalizacoes", autenticar, compradorApenas,
  validarCorpo(schemaPersonalizacao),
  (req, res, next) => personalizacaoService.criar(req.usuario!.id, req.params.id, req.body).then(p => res.status(201).json(p)).catch(next));

export const rotasDiretasProdutos = Router();

rotasDiretasProdutos.get("/artesao/pecas", autenticar, artesaoApenas, (req, res, next) =>
  controller.listarPeloArtesao(req, res).catch(next)
);
rotasDiretasProdutos.put("/artesao/pecas/:id/estoque", autenticar, artesaoApenas, (req, res, next) =>
  controller.atualizarEstoque(req, res).catch(next)
);

export default router;
