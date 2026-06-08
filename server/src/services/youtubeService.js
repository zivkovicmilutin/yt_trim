import { getYouTubeVideoId } from "../utils/validation.js";
import { createHttpError } from "../utils/httpError.js";
import { runProcess } from "../utils/processRunner.js";

export async function getVideoMetadata(url) {
  // Host requirement: yt-dlp must be installed and available on PATH, or set YTDLP_BIN.
  const result = await runProcess(getYtdlpBin(), ["--dump-json", "--no-playlist", url], {
    timeoutMs: 30000
  });

  let payload;
  try {
    payload = JSON.parse(result.stdout);
  } catch {
    throw createHttpError(502, "yt-dlp returned invalid metadata.");
  }

  const duration = Number(payload.duration || 0);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw createHttpError(400, "Could not determine video duration.");
  }

  const maxSourceDuration = Number(process.env.MAX_SOURCE_DURATION_SECONDS || 0);
  if (maxSourceDuration > 0 && duration > maxSourceDuration) {
    throw createHttpError(
      400,
      `Video is too long. Maximum source duration is ${maxSourceDuration} seconds.`
    );
  }

  return {
    title: payload.title || "Untitled YouTube video",
    duration,
    thumbnail: payload.thumbnail || null,
    videoId: payload.id || getYouTubeVideoId(url)
  };
}

export async function downloadVideo(url, outputPath, quality, section) {
  // Host requirement: yt-dlp must be installed and allowed to download this video.
  const height = quality === "best" ? null : Number(quality);
  const format = height
    ? `bestvideo[height<=${height}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${height}][ext=mp4]/best[ext=mp4]/best`
    : "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best";
  const args = ["--no-playlist", "-f", format, "--merge-output-format", "mp4"];

  if (section && Number.isFinite(section.startTime) && Number.isFinite(section.endTime)) {
    args.push("--download-sections", `*${section.startTime}-${section.endTime}`);
    args.push("--force-keyframes-at-cuts");
  }

  await runProcess(
    getYtdlpBin(),
    [...args, "-o", outputPath, url],
    { timeoutMs: 15 * 60 * 1000 }
  );
}

export async function getDirectMediaUrl(url, quality) {
  const height = quality === "best" ? null : Number(quality);
  const format = height
    ? `best[height<=${height}][ext=mp4][vcodec!=none][acodec!=none]/best[ext=mp4][vcodec!=none][acodec!=none]/best`
    : "best[ext=mp4][vcodec!=none][acodec!=none]/best";

  const result = await runProcess(
    getYtdlpBin(),
    ["--no-playlist", "-f", format, "-g", url],
    { timeoutMs: 45000 }
  );

  const mediaUrl = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith("http://") || line.startsWith("https://"));

  if (!mediaUrl) {
    throw createHttpError(502, "yt-dlp did not return a direct media URL.");
  }

  return mediaUrl;
}

function getYtdlpBin() {
  return process.env.YTDLP_BIN || "yt-dlp";
}
