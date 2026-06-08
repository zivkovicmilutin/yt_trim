import { Router } from "express";
import { getMetadata, uploadVideo, previewVideo } from "../controllers/videoController.js";

export const videoRoutes = Router();

videoRoutes.post("/metadata", getMetadata);
videoRoutes.post("/upload", uploadVideo);
videoRoutes.get("/preview/:videoId", previewVideo);
