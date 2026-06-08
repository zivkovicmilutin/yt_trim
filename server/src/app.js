import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { captionRoutes } from "./routes/captionRoutes.js";
import { combineRoutes } from "./routes/combineRoutes.js";
import { splitRoutes } from "./routes/splitRoutes.js";
import { trimRoutes } from "./routes/trimRoutes.js";
import { videoRoutes } from "./routes/videoRoutes.js";

dotenv.config();

export const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "8mb" }));
app.use(morgan("dev"));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/video", videoRoutes);
app.use("/api/trim", trimRoutes);
app.use("/api/captions", captionRoutes);
app.use("/api/combine", combineRoutes);
app.use("/api/split", splitRoutes);

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

app.use((err, _req, res, _next) => {
  const status = err.statusCode || 500;
  const message = status >= 500 ? "Unexpected server error." : err.message;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: message });
});
