import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import BpaRulesService from "../services/BpaRulesService.js";

const router = Router();

// Regras de negocio (categorias, pesos, limites, acoes) — admin ou member.
// Conteudo estatico por processo: cache curto no navegador.
router.get("/bpa/regras", authenticate, (_req, res) => {
  res.set("Cache-Control", "private, max-age=300");
  res.json(BpaRulesService.getRules());
});

export default router;
