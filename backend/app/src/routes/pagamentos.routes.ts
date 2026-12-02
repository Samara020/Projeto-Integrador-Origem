import { Router } from "express";
import { autenticar, compradorApenas } from "../middleware/auth";
import { validarCorpo } from "../middleware/validacao";
import { PagamentosController } from "../controllers/pagamentos.controller";
import { schemaPagamento } from "../schemas/api.schemas";

const router = Router();
const controller = new PagamentosController();

router.post(
  "/",
  autenticar,
  compradorApenas,
  validarCorpo(schemaPagamento),
  (req, res, next) => controller.processar(req, res).catch(next)
);

export default router;
