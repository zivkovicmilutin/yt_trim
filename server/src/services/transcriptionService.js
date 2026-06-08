import fs from "node:fs/promises";
import path from "node:path";
import { extractAudioSegment, extractRemoteAudioSegment, probeVideoDuration } from "./ffmpegService.js";
import { cleanupFiles, createTempPaths, ensureTempDir, getUploadedVideoPath } from "./fileService.js";
import { downloadVideo, getDirectMediaUrl, getVideoMetadata } from "./youtubeService.js";
import { createHttpError } from "../utils/httpError.js";
import { runProcess } from "../utils/processRunner.js";
import { isValidYouTubeUrl, validateTrimRange } from "../utils/validation.js";

export async function transcribeClip(payload = {}) {
  const id = `caption-${Date.now()}`;
  const paths = createTempPaths(id);
  const tempFiles = [paths.input, paths.audio, paths.transcriptDir];

  try {
    const { url, videoId: localVideoId, startTime, endTime, quality = "360", language = "auto" } = payload;
    const isLocal = !!localVideoId;
    const trimmedUrl = typeof url === "string" ? url.trim() : "";
    const maxDuration = Number(process.env.MAX_TRANSCRIPTION_DURATION_SECONDS || 180);

    await ensureTempDir();

    if (isLocal) {
      // ── Local video path ──────────────────────────────────────
      const inputPath = getUploadedVideoPath(localVideoId);
      try { await fs.access(inputPath); } catch {
        throw createHttpError(404, "Uploaded video not found. Please re-upload.");
      }
      const duration = await probeVideoDuration(inputPath);
      const range = validateTrimRange(startTime, endTime, duration, maxDuration);
      if (!range.valid) throw createHttpError(400, range.message);

      console.log(`[captions:${id}] extracting audio from local file ${startTime}s–${endTime}s...`);
      await extractAudioSegment(inputPath, paths.audio, Number(startTime), Number(endTime));
    } else {
      // ── YouTube path ──────────────────────────────────────────
      if (!isValidYouTubeUrl(trimmedUrl)) {
        throw createHttpError(400, "Enter a valid YouTube URL.");
      }

      console.log(`[captions:${id}] fetching metadata...`);
      const metadata = await getVideoMetadata(trimmedUrl);
      const range = validateTrimRange(startTime, endTime, metadata.duration, maxDuration);
      if (!range.valid) throw createHttpError(400, range.message);

      try {
        console.log(`[captions:${id}] extracting audio ${startTime}s–${endTime}s via direct URL...`);
        const mediaUrl = await getDirectMediaUrl(trimmedUrl, quality);
        await extractRemoteAudioSegment(mediaUrl, paths.audio, Number(startTime), Number(endTime));
      } catch (remoteError) {
        console.warn(`[captions:${id}] remote audio extraction failed, falling back to yt-dlp section download`);
        console.warn(remoteError.message);
        console.log(`[captions:${id}] downloading clip via yt-dlp...`);
        await downloadVideo(trimmedUrl, paths.input, quality, {
          startTime: Number(startTime),
          endTime: Number(endTime)
        });
        console.log(`[captions:${id}] extracting audio from downloaded clip...`);
        await extractAudioSegment(paths.input, paths.audio, 0, Number(endTime) - Number(startTime));
      }
    }

    console.log(`[captions:${id}] running whisper (model: ${process.env.WHISPER_MODEL || "base"})...`);
    await fs.mkdir(paths.transcriptDir, { recursive: true });
    await runWhisper(paths.audio, paths.transcriptDir, language);
    console.log(`[captions:${id}] transcription done, reading output...`);
    const transcript = await readWhisperJson(paths.transcriptDir);
    return normalizeTranscript(transcript);
  } finally {
    await cleanupFiles(tempFiles);
  }
}

async function runWhisper(audioPath, outputDir, language) {
  const args = [
    audioPath,
    "--model",
    process.env.WHISPER_MODEL || "base",
    "--output_format",
    "json",
    "--output_dir",
    outputDir
  ];

  if (language && language !== "auto") {
    args.push("--language", language);
  }

  // Host requirement: install a Whisper-compatible CLI and set WHISPER_BIN if it is not named "whisper".
  await runProcess(process.env.WHISPER_BIN || "whisper", args, {
    timeoutMs: Number(process.env.TRANSCRIBE_TIMEOUT_MS || 300000),
    env: { PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
  });
}

async function readWhisperJson(outputDir) {
  const entries = await fs.readdir(outputDir);
  const jsonFile = entries.find((entry) => entry.endsWith(".json"));
  if (!jsonFile) throw createHttpError(502, "Whisper did not produce a JSON transcript.");

  const content = await fs.readFile(path.join(outputDir, jsonFile), "utf8");
  try {
    return JSON.parse(content);
  } catch {
    throw createHttpError(502, "Whisper produced invalid JSON.");
  }
}

function normalizeTranscript(transcript) {
  const segments = Array.isArray(transcript.segments)
    ? transcript.segments
        .map((segment) => ({
          start: round(Number(segment.start)),
          end: round(Number(segment.end)),
          text: String(segment.text || "").trim()
        }))
        .filter((segment) => segment.text && Number.isFinite(segment.start) && Number.isFinite(segment.end))
    : [];

  return {
    text: segments.map((segment) => segment.text).join("\n"),
    segments
  };
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
