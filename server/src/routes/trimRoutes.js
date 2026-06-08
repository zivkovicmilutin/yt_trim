import { Router } from "express";
import { createTrimJob, downloadTrimJob, readTrimJob } from "../controllers/trimController.js";

export const trimRoutes = Router();

trimRoutes.post("/", createTrimJob);
trimRoutes.get("/:jobId", readTrimJob);
trimRoutes.get("/:jobId/download", downloadTrimJob);
