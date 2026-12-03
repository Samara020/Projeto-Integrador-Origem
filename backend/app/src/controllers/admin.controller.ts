import { Request, Response } from "express";
import { adminService } from "../services/painel.service";
import { catalogoService } from "../services/painel.service";
import {
  consultarColetorMonitoramento,
  obterTelemetriaRede,
  registrarResultadoBenchmark,
} from "../services/monitoramento.service";

export class AdminController {
  async metricas(req: Request, res: Response) {
    const resultado = await adminService.metricasAdmin();
    return res.json(resultado);
  }

  async buscarPerfil(req: Request, res: Response) {
    const resultado = await adminService.buscarPerfilAdmin(req.usuario!.id);
    return res.json(resultado);
  }

  async atualizarPerfil(req: Request, res: Response) {
    const resultado = await adminService.atualizarPerfilAdmin(req.usuario!.id, req.body);
    return res.json(resultado);
  }

  async alterarSenha(req: Request, res: Response) {
    const resultado = await adminService.alterarSenhaAdmin(req.usuario!.id, req.body);
    return res.json(resultado);
  }

  async monitoramentoRede(_req: Request, res: Response) {
    return res.json(await obterTelemetriaRede());
  }

  async registrarBenchmarkRede(req: Request, res: Response) {
    return res.status(201).json(registrarResultadoBenchmark(req.body));
  }

  async coletorMonitoramento(req: Request, res: Response) {
    const recurso = String(req.params.recurso ?? "");
    const resultado = await consultarColetorMonitoramento(
      recurso,
      req.query as Record<string, unknown>,
    );
    return res.status(resultado.status).json(resultado.payload);
  }
}

export class CatalogoController {
  async categorias(req: Request, res: Response) {
    const { dados, cacheStatus } = await catalogoService.categoriasComCache();
    res.setHeader("X-Cache", cacheStatus);
    return res.json(dados);
  }

  async tecnicas(req: Request, res: Response) {
    const { dados, cacheStatus } = await catalogoService.tecnicasComCache();
    res.setHeader("X-Cache", cacheStatus);
    return res.json(dados);
  }

  async regioes(req: Request, res: Response) {
    const { dados, cacheStatus } = await catalogoService.regioesComCache();
    res.setHeader("X-Cache", cacheStatus);
    return res.json(dados);
  }

  async indicadores(_req: Request, res: Response) {
    const { dados, cacheStatus } = await catalogoService.indicadoresComCache();
    res.setHeader("X-Cache", cacheStatus);
    return res.json(dados);
  }
}
