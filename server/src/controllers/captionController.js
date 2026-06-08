import crypto from "node:crypto";
import fs from "node:fs/promises";
import { createHttpError } from "../utils/httpError.js";
import { transcribeClip } from "../services/transcriptionService.js";
import { ensureFontDir, getFontPath } from "../services/fileService.js";

export async function transcribeCaptions(req, res, next) {
  try {
    res.json(await transcribeClip(req.body));
  } catch (error) {
    next(error);
  }
}

export async function uploadFont(req, res, next) {
  try {
    const { name, data, ext } = req.body || {};

    const allowed = ["ttf", "otf", "woff", "woff2"];
    const safeExt = String(ext || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!allowed.includes(safeExt)) {
      throw createHttpError(400, "Unsupported font format. Use TTF, OTF, WOFF, or WOFF2.");
    }
    if (!data || typeof data !== "string") {
      throw createHttpError(400, "No font data provided.");
    }

    const buffer = Buffer.from(data, "base64");
    if (buffer.length > 5 * 1024 * 1024) {
      throw createHttpError(400, "Font file too large (max 5 MB).");
    }

    const fontId = crypto.randomUUID();
    await ensureFontDir();
    await fs.writeFile(getFontPath(fontId, safeExt), buffer);

    res.json({ fontId, originalName: String(name || "custom-font") });
  } catch (error) {
    next(error);
  }
}
