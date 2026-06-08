import { Router } from "express";
import { startSplit, pollSplit, downloadSplit } from "../controllers/splitController.js";

export const splitRoutes = Router();
splitRoutes.post("/start", startSplit);
splitRoutes.get("/:id", pollSplit);
splitRoutes.get("/:id/download", downloadSplit);
