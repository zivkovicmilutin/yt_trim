import path from "node:path";
import fs from "node:fs/promises";
import { nanoid } from "nanoid";
import multer from "multer";
import { getVideoMetadata } from "../services/youtubeService.js";
import { probeVideoDuration } from "../services/ffmpegService.js";
import { getTempDir, getUploadedVideoPath } from "../services/fileService.js";
import { createHttpError } from "../utils/httpError.js";
import { isValidYouTubeUrl } from "../utils/validation.js";

// ── Multer setup ────────────────────────────────────────────────
const ALLOWED_VIDEO_EXTS = new Set([".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v"]);

const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      const dir = getTempDir();
      await fs.mkdir(dir, { recursive: true });
      cb(null, dir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const id = nanoid(12);
    const ext = path.extname(file.originalname).toLowerCase() || ".mp4";
    cb(null, `${id}-upload${ext}`);
  },
});

export const videoUploadMiddleware = multer({
  storage,
  limits: { fileSize: 4 * 1024 * 1024 * 1024 }, // 4 GB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_VIDEO_EXTS.has(ext)) return cb(null, true);
    cb(createHttpError(400, "Unsupported format. Upload MP4, MOV, AVI, MKV, or WEBM."));
  },
}).single("video");

// ── Handlers ────────────────────────────────────────────────────
export async function getMetadata(req, res, next) {
  try {
    const { url } = req.body || {};
    if (!isValidYouTubeUrl(url)) {
      throw createHttpError(400, "Enter a valid YouTube URL.");
    }
    const metadata = await getVideoMetadata(url.trim());
    res.json(metadata);
  } catch (error) {
    next(error);
  }
}

export function uploadVideo(req, res, next) {
  videoUploadMiddleware(req, res, async (err) => {
    if (err) return next(err instanceof multer.MulterError ? createHttpError(400, err.message) : err);
    try {
      if (!req.file) throw createHttpError(400, "No video file provided.");

      const { filename, originalname, size } = req.file;
      const duration = await probeVideoDuration(getUploadedVideoPath(filename));
      const title = path.basename(originalname, path.extname(originalname));

      res.json({ videoId: filename, title, duration, size });
    } catch (error) {
      next(error);
    }
  });
}

export async function previewVideo(req, res, next) {
  try {
    const { videoId } = req.params;
    if (!/^[A-Za-z0-9_-]+-upload\.[A-Za-z0-9]+$/.test(videoId)) {
      throw createHttpError(400, "Invalid video ID.");
    }
    const filePath = path.resolve(getTempDir(), videoId);
    if (!filePath.startsWith(path.resolve(getTempDir()))) {
      throw createHttpError(400, "Invalid video ID.");
    }
    await fs.access(filePath);
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.sendFile(filePath);
  } catch (error) {
    if (error.code === "ENOENT") return next(createHttpError(404, "Video not found."));
    next(error);
  }
}
