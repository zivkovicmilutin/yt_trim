import fs from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import {
  applyFadeToSegment,
  concatVideoFiles,
  createGapSegment,
  trimFormattedWithFfmpeg,
  trimRemoteFormattedWithFfmpeg,
} from "./ffmpegService.js";
import {
  cleanupFiles,
  ensureTempDir,
  getTempDir,
  getUploadedVideoPath,
  resolveFontFile,
} from "./fileService.js";
import { downloadVideo, getDirectMediaUrl } from "./youtubeService.js";
import { resolveCaptionOptions } from "./captionStyleService.js";
import { resolveSocialFormat } from "./socialFormatService.js";
import { createHttpError } from "../utils/httpError.js";
import { isValidYouTubeUrl } from "../utils/validation.js";

const jobs = new Map();
const TTL = Number(process.env.COMBINE_JOB_TTL_MS || 30 * 60 * 1000);

export function startCombineJob(payload) {
  const id = nanoid(12);
  const job = {
    id, status: "queued", phase: "Queued",
    message: "Waiting to start.", progress: 0,
    outputPath: null, error: null,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  jobs.set(id, job);
  runCombineJob(id, payload).catch((err) => {
    patch(id, {
      status: "failed", phase: "Failed",
      message: err.message || "Combine failed.",
      error: err.message || "Combine failed.", progress: 100,
    });
  });
  return publicJob(job);
}

export function getCombineJob(id) {
  const job = jobs.get(id);
  if (!job) throw createHttpError(404, "Combine job not found.");
  return publicJob(job);
}

export function getCombineJobForDownload(id) {
  const job = jobs.get(id);
  if (!job) throw createHttpError(404, "Combine job not found.");
  if (job.status !== "completed" || !job.outputPath) {
    throw createHttpError(400, "Combine job is not ready for download.");
  }
  return job;
}

export async function finishCombineJobDownload(id) {
  const job = jobs.get(id);
  if (!job) return;
  await cleanupFiles([job.outputPath]);
  jobs.delete(id);
}

async function runCombineJob(id, payload) {
  const { clips = [], transitions = [], socialFormat: sfInput } = payload || {};

  if (!clips.length)   throw createHttpError(400, "No clips provided.");
  if (clips.length > 20) throw createHttpError(400, "Maximum 20 clips per combine job.");

  const socialFormat = resolveSocialFormat(sfInput);
  const gapW = socialFormat.width  || 1920;
  const gapH = socialFormat.height || 1080;

  const allTempFiles = [];
  const segmentsToConcat = [];

  await ensureTempDir();

  try {
    patch(id, { status: "running", phase: "Processing clips", progress: 5 });

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const pct  = Math.round(5 + (i / clips.length) * 74);
      patch(id, {
        phase: `Clip ${i + 1} / ${clips.length}`,
        message: `Trimming "${clip.title || `clip ${i + 1}`}"…`,
        progress: pct,
      });

      const segPath    = path.join(getTempDir(), `${id}-seg-${i}.mp4`);
      allTempFiles.push(segPath);

      const clipDuration = Math.max(0, Number(clip.endTime) - Number(clip.startTime));
      const captions     = resolveCaptionOptions(clip.captions, clipDuration);
      if (captions.enabled && captions.customFontId) {
        const fontFile = await resolveFontFile(captions.customFontId);
        if (fontFile) captions.fontFile = fontFile;
      }

      if (clip.source === "local") {
        const inputPath = getUploadedVideoPath(clip.videoId);
        await fs.access(inputPath).catch(() => {
          throw createHttpError(404, `Uploaded file for clip ${i + 1} not found. Please re-upload.`);
        });
        await trimFormattedWithFfmpeg(
          inputPath, segPath,
          Number(clip.startTime), Number(clip.endTime),
          socialFormat, captions
        );
      } else {
        if (!isValidYouTubeUrl(clip.url)) throw createHttpError(400, `Invalid YouTube URL for clip ${i + 1}.`);
        try {
          const mediaUrl = await getDirectMediaUrl(clip.url, clip.quality || "720");
          await trimRemoteFormattedWithFfmpeg(
            mediaUrl, segPath,
            Number(clip.startTime), Number(clip.endTime),
            socialFormat, captions
          );
        } catch {
          const dlPath = path.join(getTempDir(), `${id}-dl-${i}.mp4`);
          allTempFiles.push(dlPath);
          await downloadVideo(clip.url, dlPath, clip.quality || "720", {
            startTime: Number(clip.startTime),
            endTime:   Number(clip.endTime),
          });
          await trimFormattedWithFfmpeg(dlPath, segPath, 0, clipDuration, socialFormat, captions);
        }
      }

      // Apply fade-to-black transitions on clip edges
      const transBefore = i > 0             ? (transitions[i - 1] || { type: "cut" }) : null;
      const transAfter  = i < clips.length - 1 ? (transitions[i]     || { type: "cut" }) : null;
      const fadeIn  = transBefore?.type === "fade"
        ? Math.min(clipDuration / 3, Number(transBefore.duration) || 0.4) : 0;
      const fadeOut = transAfter?.type  === "fade"
        ? Math.min(clipDuration / 3, Number(transAfter.duration)  || 0.4) : 0;

      if (fadeIn > 0 || fadeOut > 0) {
        const fadedPath = path.join(getTempDir(), `${id}-seg-${i}-faded.mp4`);
        allTempFiles.push(fadedPath);
        await applyFadeToSegment(segPath, fadedPath, clipDuration, fadeIn, fadeOut);
        segmentsToConcat.push(fadedPath);
      } else {
        segmentsToConcat.push(segPath);
      }

      // Insert black gap after this clip if the next transition is a gap
      if (transAfter?.type === "gap") {
        const gapPath     = path.join(getTempDir(), `${id}-gap-${i}.mp4`);
        const gapDuration = Math.min(5, Math.max(0.1, Number(transAfter.duration) || 0.5));
        allTempFiles.push(gapPath);
        await createGapSegment(gapPath, gapDuration, gapW, gapH);
        segmentsToConcat.push(gapPath);
      }
    }

    patch(id, { phase: "Combining", message: "Concatenating segments…", progress: 80 });

    const outputPath = path.join(getTempDir(), `${id}-combined.mp4`);

    if (segmentsToConcat.length === 1) {
      await fs.copyFile(segmentsToConcat[0], outputPath);
    } else {
      await concatVideoFiles(segmentsToConcat, outputPath);
    }

    await cleanupFiles(allTempFiles);

    patch(id, {
      status: "completed", phase: "Ready",
      message: "Combined video is ready to download.",
      progress: 100, outputPath,
    });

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
  console.info(`[combine:${id}] ${job.phase}: ${job.message}`);
}

function publicJob(job) {
  return {
    id: job.id, status: job.status, phase: job.phase,
    message: job.message, progress: job.progress, error: job.error,
    downloadUrl: job.status === "completed" ? `/api/combine/${job.id}/download` : null,
    createdAt: job.createdAt, updatedAt: job.updatedAt,
  };
}
