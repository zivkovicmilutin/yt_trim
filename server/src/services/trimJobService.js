import fs from "node:fs/promises";
import { nanoid } from "nanoid";
import {
  probeVideoDuration,
  trimFormattedWithFfmpeg,
  trimRemoteFormattedWithFfmpeg
} from "./ffmpegService.js";
import { cleanupFiles, createTempPaths, ensureTempDir, getUploadedVideoPath, resolveFontFile } from "./fileService.js";
import { downloadVideo, getDirectMediaUrl, getVideoMetadata } from "./youtubeService.js";
import { createHttpError } from "../utils/httpError.js";
import { isValidYouTubeUrl, validateTrimRange } from "../utils/validation.js";
import { getCaptionStyleLabel, resolveCaptionOptions } from "./captionStyleService.js";
import { getSocialFormatLabel, resolveSocialFormat } from "./socialFormatService.js";

const jobs = new Map();
const jobTtlMs = Number(process.env.TRIM_JOB_TTL_MS || 30 * 60 * 1000);

export function startTrimJob(payload) {
  const id = nanoid(12);
  const job = {
    id,
    status: "queued",
    phase: "Queued",
    message: "Waiting to start export.",
    progress: 1,
    filename: null,
    outputPath: null,
    error: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  jobs.set(id, job);
  runTrimJob(id, payload).catch((error) => {
    updateJob(id, {
      status: "failed",
      phase: "Failed",
      message: error.message || "Export failed.",
      error: error.message || "Export failed.",
      progress: 100
    });
  });

  return publicJob(job);
}

export function getTrimJob(id) {
  const job = jobs.get(id);
  if (!job) throw createHttpError(404, "Trim job not found.");
  return publicJob(job);
}

export function getTrimJobDownload(id) {
  const job = jobs.get(id);
  if (!job) throw createHttpError(404, "Trim job not found.");
  if (job.status !== "completed" || !job.outputPath) {
    throw createHttpError(400, "Trim job is not ready for download.");
  }
  return job;
}

export async function finishTrimJobDownload(id) {
  const job = jobs.get(id);
  if (!job) return;
  await cleanupFiles([job.outputPath]);
  jobs.delete(id);
}

async function runTrimJob(id, payload) {
  const tempFiles = [];
  let outputPath = null;
  const {
    url,
    videoId: localVideoId,
    startTime,
    endTime,
    format = "mp4",
    quality = "720",
    socialFormat: socialFormatInput,
    captions: captionInput
  } = payload || {};
  let metadata = null;
  const isLocal = !!localVideoId;
  const trimmedUrl = typeof url === "string" ? url.trim() : "";
  const socialFormat = resolveSocialFormat(socialFormatInput);
  const clipDuration = Math.max(0, Number(endTime) - Number(startTime));
  const captions = resolveCaptionOptions(captionInput, clipDuration);
  if (captions.enabled && captions.customFontId) {
    const fontFile = await resolveFontFile(captions.customFontId);
    if (fontFile) captions.fontFile = fontFile;
  }

  try {
    updateJob(id, {
      status: "running",
      phase: "Validating",
      message: `Checking source, trim range, ${getSocialFormatLabel(socialFormat)}, and ${getCaptionStyleLabel(captions)}.`,
      progress: 5
    });

    if (!isLocal && !isValidYouTubeUrl(trimmedUrl)) {
      throw createHttpError(400, "Enter a valid YouTube URL.");
    }

    if (format !== "mp4") {
      throw createHttpError(400, "Only MP4 export is currently supported.");
    }

    await ensureTempDir();
    const maxClipDuration = Number(process.env.MAX_CLIP_DURATION_SECONDS || 600);
    const paths = createTempPaths(id);
    outputPath = paths.output;

    // ── Local video path ────────────────────────────────────────
    if (isLocal) {
      const inputPath = getUploadedVideoPath(localVideoId);
      try { await fs.access(inputPath); } catch {
        throw createHttpError(404, "Uploaded video not found. Please re-upload.");
      }

      updateJob(id, {
        phase: "Reading metadata",
        message: "Probing uploaded video duration.",
        progress: 12
      });

      const duration = await probeVideoDuration(inputPath);
      const range = validateTrimRange(startTime, endTime, duration, maxClipDuration);
      if (!range.valid) throw createHttpError(400, range.message);

      updateJob(id, {
        phase: "Rendering clip",
        message: `FFmpeg is trimming, formatting for ${getSocialFormatLabel(socialFormat)}, and applying ${getCaptionStyleLabel(captions)}.`,
        progress: 45
      });

      await trimFormattedWithFfmpeg(
        inputPath,
        paths.output,
        Number(startTime),
        Number(endTime),
        socialFormat,
        captions
      );

    // ── YouTube path ────────────────────────────────────────────
    } else {
      tempFiles.push(paths.input);

      updateJob(id, {
        phase: "Reading metadata",
        message: "Getting video duration and title with yt-dlp.",
        progress: 12
      });

      metadata = await getVideoMetadata(trimmedUrl);
      const range = validateTrimRange(startTime, endTime, metadata.duration, maxClipDuration);
      if (!range.valid) throw createHttpError(400, range.message);

      updateJob(id, {
        phase: "Resolving stream",
        message: "Asking yt-dlp for a direct media URL.",
        progress: 25
      });

      try {
        const mediaUrl = await getDirectMediaUrl(trimmedUrl, quality);

        updateJob(id, {
          phase: "Rendering clip",
          message: `FFmpeg is seeking, trimming, formatting for ${getSocialFormatLabel(socialFormat)}, and applying ${getCaptionStyleLabel(captions)}.`,
          progress: 45
        });

        await trimRemoteFormattedWithFfmpeg(
          mediaUrl,
          paths.output,
          Number(startTime),
          Number(endTime),
          socialFormat,
          captions
        );
      } catch (remoteError) {
        console.warn(`[trim:${id}] remote trim failed, falling back to yt-dlp section download`);
        console.warn(remoteError.message);

        updateJob(id, {
          phase: "Downloading section",
          message: "Fast stream trim failed. Downloading only the selected section with yt-dlp.",
          progress: 40
        });

        await downloadVideo(trimmedUrl, paths.input, quality, {
          startTime: Number(startTime),
          endTime: Number(endTime)
        });

        updateJob(id, {
          phase: "Rendering clip",
          message: `FFmpeg is encoding, formatting for ${getSocialFormatLabel(socialFormat)}, and applying ${getCaptionStyleLabel(captions)}.`,
          progress: 75
        });

        await trimFormattedWithFfmpeg(
          paths.input,
          paths.output,
          0,
          Number(endTime) - Number(startTime),
          socialFormat,
          captions
        );
      }
    }

    await cleanupFiles(tempFiles);

    updateJob(id, {
      status: "completed",
      phase: "Ready",
      message: "Clip is ready to download.",
      progress: 100,
      filename: safeDownloadName(metadata.title, id),
      outputPath: paths.output
    });

    scheduleExpiry(id);
  } catch (error) {
    await cleanupFiles([...tempFiles, outputPath]);
    updateJob(id, {
      status: "failed",
      phase: "Failed",
      message: error.message || "Export failed.",
      error: error.message || "Export failed.",
      progress: 100
    });
    scheduleExpiry(id);
  }
}

function updateJob(id, patch) {
  const job = jobs.get(id);
  if (!job) return;
  Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  console.info(`[trim:${id}] ${job.phase}: ${job.message}`);
}

function publicJob(job) {
  return {
    id: job.id,
    status: job.status,
    phase: job.phase,
    message: job.message,
    progress: job.progress,
    filename: job.filename,
    error: job.error,
    downloadUrl: job.status === "completed" ? `/api/trim/${job.id}/download` : null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt
  };
}

function scheduleExpiry(id) {
  windowlessSetTimeout(async () => {
    const job = jobs.get(id);
    if (!job) return;
    await cleanupFiles([job.outputPath]);
    jobs.delete(id);
  }, jobTtlMs);
}

function windowlessSetTimeout(callback, delay) {
  return setTimeout(callback, delay);
}

function safeDownloadName(title, id) {
  const base = String(title || "youtube-clip")
    .replace(/[^\w\s.-]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 80)
    .replace(/^-+|-+$/g, "");

  return `${base || "youtube-clip"}-${id}.mp4`;
}
