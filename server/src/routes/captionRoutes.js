import { Router } from "express";
import { transcribeCaptions, uploadFont } from "../controllers/captionController.js";

export const captionRoutes = Router();

captionRoutes.post("/transcribe", transcribeCaptions);
captionRoutes.post("/upload-font", uploadFont);
