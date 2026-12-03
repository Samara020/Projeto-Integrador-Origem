import { Router } from "express";
import { autenticar, artesaoApenas, compradorApenas } from "../middleware/auth";
import { validarCorpo } from "../middleware/validacao";
import { PedidosController } from "../controllers/pedidos.controller";
import { schemaCheckout, schemaStatus } from "../schemas/api.schemas";

const router = Router();
export const rotasDiretasPedidos = Router();
const controller = new PedidosController();

router.post(
  "/checkout",
  autenticar,
  compradorApenas,
  validarCorpo(schemaCheckout),
  (req, res, next) => controller.checkout(req, res).catch(next)
);

router.get(
  "/comprador/pedidos",
  autenticar,
  compradorApenas,
  (req, res, next) => controller.listar(req, res).catch(next)
);

router.get(
  "/artesao/pedidos",
  autenticar,
  artesaoApenas,
  (req, res, next) => controller.listarRecebidos(req, res).catch(next)
);

router.put(
  "/artesao/pedidos/:id/status",
  autenticar,
  artesaoApenas,
  validarCorpo(schemaStatus),
  (req, res, next) => controller.atualizarStatus(req, res).catch(next)
);

router.get(
  "/notificacoes",
  autenticar,
  (req, res, next) => controller.listarNotificacoes(req, res).catch(next)
);

router.get(
  "/:id/notificacoes",
  autenticar,
  (req, res, next) => controller.listarNotificacoes(req, res).catch(next)
);

router.get(
  "/:id",
  autenticar,
  compradorApenas,
  (req, res, next) => controller.buscar(req, res).catch(next)
);

// Rotas diretas do Contrato de API (sem o prefixo /pedidos)
rotasDiretasPedidos.get(
  "/notificacoes",
  autenticar,
  (req, res, next) => controller.listarNotificacoes(req, res).catch(next)
);
rotasDiretasPedidos.get(
  "/comprador/pedidos",
  autenticar,
  compradorApenas,
  (req, res, next) => controller.listar(req, res).catch(next)
);

rotasDiretasPedidos.get(
  "/artesao/pedidos",
  autenticar,
  artesaoApenas,
  (req, res, next) => controller.listarRecebidos(req, res).catch(next)
);

rotasDiretasPedidos.put(
  "/artesao/pedidos/:id/status",
  autenticar,
  artesaoApenas,
  validarCorpo(schemaStatus),
  (req, res, next) => controller.atualizarStatus(req, res).catch(next)
);

export default router;
