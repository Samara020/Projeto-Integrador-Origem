import { Router } from "express";
import { autenticar } from "../middleware/auth";
import { SuporteController } from "../controllers/suporte.controller";
import { suporteService } from "../services/suporte.service";
import { validarCorpo } from "../middleware/validacao";
import {
  schemaMensagemTicket,
  schemaStatusTicket,
  schemaTicket,
} from "../schemas/api.schemas";

const router = Router();
const controller = new SuporteController();

router.post("/tickets", autenticar, (req, res, next) => {
  schemaTicket.parse(req.body);
  return controller.abrir(req, res).catch(next);
});

router.get("/tickets", autenticar, (req, res, next) =>
  controller.listar(req, res).catch(next)
);

router.get("/tickets/:id", autenticar, (req, res, next) =>
  controller.buscarPorId(req, res).catch(next)
);

router.post("/tickets/:id/mensagens", autenticar,
  validarCorpo(schemaMensagemTicket),
  (req, res, next) => suporteService.responder(req.params.id, req.usuario!.id, req.body.texto).then(t => res.json(t)).catch(next));

router.put("/tickets/:id/status", autenticar,
  validarCorpo(schemaStatusTicket),
  (req, res, next) => suporteService.alterarStatus(req.params.id, req.usuario!.id, req.body.status).then(t => res.json(t)).catch(next));

export default router;
