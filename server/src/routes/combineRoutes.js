import { Router } from "express";
import { downloadCombine, pollCombine, startCombine } from "../controllers/combineController.js";

export const combineRoutes = Router();
combineRoutes.post("/start", startCombine);
combineRoutes.get("/:id", pollCombine);
combineRoutes.get("/:id/download", downloadCombine);
