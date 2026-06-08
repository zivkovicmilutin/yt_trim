import fs from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { trimWithFfmpeg, trimRemoteWithFfmpeg, splitVideosWithFfmpeg } from "./ffmpegService.js";
import { cleanupFiles, ensureTempDir, getTempDir, getUploadedVideoPath, resolveFontFile } from "./fileService.js";
import { resolveCaptionOptions } from "./captionStyleService.js";
import { downloadVideo, getDirectMediaUrl } from "./youtubeService.js";
import { createHttpError } from "../utils/httpError.js";
import { isValidYouTubeUrl } from "../utils/validation.js";

const jobs = new Map();
const TTL = Number(process.env.SPLIT_JOB_TTL_MS || 30 * 60 * 1000);

export function startSplitJob(payload) {
  const id = nanoid(12);
  const job = {
    id, status: "queued", phase: "Queued",
    message: "Waiting to start.", progress: 0,
    outputPath: null, error: null,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  jobs.set(id, job);
  runSplitJob(id, payload).catch(err =>
    patch(id, { status: "failed", phase: "Failed", message: err.message || "Split failed.", error: err.message, progress: 100 })
  );
  return publicJob(job);
}

export function getSplitJob(id) {
  const job = jobs.get(id);
  if (!job) throw createHttpError(404, "Split job not found.");
  return publicJob(job);
}

export function getSplitJobForDownload(id) {
  const job = jobs.get(id);
  if (!job) throw createHttpError(404, "Split job not found.");
  if (job.status !== "completed" || !job.outputPath) throw createHttpError(400, "Split job is not ready for download.");
  return job;
}

export async function finishSplitJobDownload(id) {
  const job = jobs.get(id);
  if (!job) return;
  await cleanupFiles([job.outputPath]);
  jobs.delete(id);
}

async function runSplitJob(id, payload) {
  const { cells = [], layout = {}, syncMode = "simultaneous", outputWidth = 1920, outputHeight = 1080 } = payload || {};
  if (!cells.length) throw createHttpError(400, "No cells provided.");
  if (cells.length > 10) throw createHttpError(400, "Maximum 10 cells.");
  if (cells.some(c => !c.clip)) throw createHttpError(400, "All cells must have a clip assigned.");

  const allTempFiles = [];
  const clipPaths = [];
  await ensureTempDir();

  try {
    patch(id, { status: "running", phase: "Processing clips", progress: 5 });

    for (let i = 0; i < cells.length; i++) {
      const { clip } = cells[i];
      const pct = Math.round(5 + (i / cells.length) * 70);
      patch(id, { phase: `Cell ${i + 1} / ${cells.length}`, message: `Downloading "${clip.title || `clip ${i + 1}`}"…`, progress: pct });

      const clipPath = path.join(getTempDir(), `${id}-clip-${i}.mp4`);
      allTempFiles.push(clipPath);
      const dur = Math.max(0.1, Number(clip.endTime) - Number(clip.startTime));

      if (clip.source === "local") {
        const inputPath = getUploadedVideoPath(clip.videoId);
        await fs.access(inputPath).catch(() => { throw createHttpError(404, `Uploaded file for cell ${i + 1} not found. Please re-upload.`); });
        await trimWithFfmpeg(inputPath, clipPath, Number(clip.startTime), Number(clip.endTime));
      } else {
        if (!isValidYouTubeUrl(clip.url)) throw createHttpError(400, `Invalid YouTube URL for cell ${i + 1}.`);
        try {
          const mediaUrl = await getDirectMediaUrl(clip.url, clip.quality || "720");
          await trimRemoteWithFfmpeg(mediaUrl, clipPath, Number(clip.startTime), Number(clip.endTime));
        } catch {
          const dlPath = path.join(getTempDir(), `${id}-dl-${i}.mp4`);
          allTempFiles.push(dlPath);
          await downloadVideo(clip.url, dlPath, clip.quality || "720", { startTime: Number(clip.startTime), endTime: Number(clip.endTime) });
          await trimWithFfmpeg(dlPath, clipPath, 0, dur);
        }
      }
      clipPaths.push(clipPath);
    }

    patch(id, { phase: "Compositing", message: "Rendering split screen…", progress: 80 });

    // Resolve captions for each cell before compositing
    const cellsWithCaptions = await Promise.all(cells.map(async (c, i) => {
      const dur = Math.max(0.1, Number(c.clip.endTime) - Number(c.clip.startTime));
      const resolved = resolveCaptionOptions(c.captions, dur);
      if (resolved.enabled && resolved.customFontId) {
        resolved.fontFile = await resolveFontFile(resolved.customFontId).catch(() => null);
      }
      return { ...c, resolvedCaptions: resolved };
    }));

    const outputPath = path.join(getTempDir(), `${id}-split.mp4`);
    await splitVideosWithFfmpeg({ clipPaths, cells: cellsWithCaptions, layout, syncMode, outputWidth, outputHeight, outputPath });
    await cleanupFiles(allTempFiles);

    patch(id, { status: "completed", phase: "Ready", message: "Split video is ready to download.", progress: 100, outputPath });

    setTimeout(async () => {
      const j = jobs.get(id);
      if (!j) return;
      await cleanupFiles([j.outputPath]);
      jobs.delete(id);
    }, TTL);
  } catch (err) {
    await cleanupFiles(allTempFiles);
    throw err;
  }
}

function patch(id, delta) {
  const job = jobs.get(id);
  if (!job) return;
  Object.assign(job, delta, { updatedAt: new Date().toISOString() });
  console.info(`[split:${id}] ${job.phase}: ${job.message}`);
}

function publicJob(job) {
  return {
    id: job.id, status: job.status, phase: job.phase,
    message: job.message, progress: job.progress, error: job.error,
    downloadUrl: job.status === "completed" ? `/api/split/${job.id}/download` : null,
    createdAt: job.createdAt, updatedAt: job.updatedAt,
  };
}
