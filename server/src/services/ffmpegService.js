import fs from "node:fs/promises";
import { runProcess } from "../utils/processRunner.js";

export async function probeVideoDuration(inputPath) {
  const { stdout } = await runProcess(
    process.env.FFPROBE_BIN || "ffprobe",
    ["-v", "quiet", "-show_entries", "format=duration", "-of", "json", "-i", inputPath],
    { timeoutMs: 15000 }
  );
  const data = JSON.parse(stdout);
  return parseFloat(data?.format?.duration ?? "0");
}

export async function trimWithFfmpeg(inputPath, outputPath, startTime, endTime) {
  const duration = Math.max(0, endTime - startTime);

  // Host requirement: FFmpeg must be installed and available on PATH, or set FFMPEG_BIN.
  await runProcess(
    process.env.FFMPEG_BIN || "ffmpeg",
    [
      "-y",
      "-ss",
      String(startTime),
      "-i",
      inputPath,
      "-t",
      String(duration),
      ...buildVideoFilterArgs(),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      outputPath
    ],
    { timeoutMs: 15 * 60 * 1000 }
  );
}

export async function trimRemoteWithFfmpeg(inputUrl, outputPath, startTime, endTime) {
  const duration = Math.max(0, endTime - startTime);

  // Fast path for long YouTube videos: seek against the direct media URL instead of downloading the full source.
  await runProcess(
    process.env.FFMPEG_BIN || "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-reconnect",
      "1",
      "-reconnect_streamed",
      "1",
      "-reconnect_delay_max",
      "5",
      "-ss",
      String(startTime),
      "-i",
      inputUrl,
      "-t",
      String(duration),
      ...buildVideoFilterArgs(),
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "23",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      outputPath
    ],
    { timeoutMs: Number(process.env.TRIM_TIMEOUT_MS || 240000) }
  );
}

export async function trimFormattedWithFfmpeg(
  inputPath,
  outputPath,
  startTime,
  endTime,
  socialFormat,
  captions
) {
  const duration = Math.max(0, endTime - startTime);

  await runProcess(
    process.env.FFMPEG_BIN || "ffmpeg",
    [
      "-y",
      "-ss",
      String(startTime),
      "-i",
      inputPath,
      "-t",
      String(duration),
      ...buildVideoFilterArgs(socialFormat, captions, duration),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      outputPath
    ],
    { timeoutMs: Number(process.env.TRIM_TIMEOUT_MS || 240000) }
  );
}

export async function trimRemoteFormattedWithFfmpeg(
  inputUrl,
  outputPath,
  startTime,
  endTime,
  socialFormat,
  captions
) {
  const duration = Math.max(0, endTime - startTime);

  await runProcess(
    process.env.FFMPEG_BIN || "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-reconnect",
      "1",
      "-reconnect_streamed",
      "1",
      "-reconnect_delay_max",
      "5",
      "-ss",
      String(startTime),
      "-i",
      inputUrl,
      "-t",
      String(duration),
      ...buildVideoFilterArgs(socialFormat, captions, duration),
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      outputPath
    ],
    { timeoutMs: Number(process.env.TRIM_TIMEOUT_MS || 240000) }
  );
}

export async function extractAudioSegment(inputPath, outputPath, startTime, endTime) {
  const duration = Math.max(0, endTime - startTime);

  await runProcess(
    process.env.FFMPEG_BIN || "ffmpeg",
    [
      "-y",
      "-ss",
      String(startTime),
      "-i",
      inputPath,
      "-t",
      String(duration),
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      outputPath
    ],
    { timeoutMs: Number(process.env.TRANSCRIBE_TIMEOUT_MS || 300000) }
  );
}

export async function extractRemoteAudioSegment(inputUrl, outputPath, startTime, endTime) {
  const duration = Math.max(0, endTime - startTime);

  await runProcess(
    process.env.FFMPEG_BIN || "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-reconnect",
      "1",
      "-reconnect_streamed",
      "1",
      "-reconnect_delay_max",
      "5",
      "-ss",
      String(startTime),
      "-i",
      inputUrl,
      "-t",
      String(duration),
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      outputPath
    ],
    { timeoutMs: Number(process.env.TRANSCRIBE_TIMEOUT_MS || 300000) }
  );
}

function buildVideoFilterArgs(socialFormat, captions, clipDuration) {
  const filters = [];

  if (socialFormat && socialFormat.id !== "original") {
    const { width, height, fit } = socialFormat;
    if (Number.isInteger(width) && Number.isInteger(height)) {
      if (fit === "stretch") {
        filters.push(`scale=${width}:${height}`);
      } else if (fit === "pad") {
        filters.push(
          `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
          `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`
        );
      } else {
        filters.push(
          `scale=${width}:${height}:force_original_aspect_ratio=increase`,
          `crop=${width}:${height}`
        );
      }
    }
  }

  filters.push(...buildCaptionFilters(captions, socialFormat, clipDuration));

  if (!filters.length) return ["-pix_fmt", "yuv420p"];
  return ["-vf", filters.join(","), "-pix_fmt", "yuv420p"];
}

function buildCaptionFilters(captions, socialFormat, clipDuration) {
  if (!captions?.enabled || !captions.lines?.length) return [];

  const fontSize = getFontSize(socialFormat);
  const style = getCaptionDrawStyle(captions);

  // Use drag-placed x/y percentages when available, else fall back to placement zone
  const xExpr = captions.positionX != null
    ? `w*${(captions.positionX / 100).toFixed(4)}-text_w/2`
    : "(w-text_w)/2";
  const yExpr = captions.positionY != null
    ? `h*${(captions.positionY / 100).toFixed(4)}-text_h/2`
    : getCaptionY(captions.placement);

  return captions.lines.map((line) => {
    const text = escapeDrawTextText(formatCaptionText(line.text, captions.textCase));
    const start = Math.max(0, Number(line.start) || 0);
    const end = Math.min(Number(clipDuration) || Number(line.end) || start + 2, Number(line.end) || start + 2);

    const fontArg = captions.fontFile
      ? `fontfile='${escapeDrawTextPath(captions.fontFile)}'`
      : `font='${captions.font}'`;

    return [
      `drawtext=text='${text}'`,
      fontArg,
      `fontsize=${fontSize}`,
      `fontcolor=${toFfmpegColor(style.fontColor)}`,
      `x=${xExpr}`,
      `y=${yExpr}`,
      `borderw=${style.borderWidth}`,
      `bordercolor=${toFfmpegColor(style.borderColor)}`,
      `shadowcolor=black`,
      `shadowx=${style.shadow}`,
      `shadowy=${style.shadow}`,
      `box=${style.box ? 1 : 0}`,
      `boxcolor=${toFfmpegColor(style.boxColor)}@${style.boxOpacity}`,
      `boxborderw=${style.boxBorder}`,
      `line_spacing=${Math.round(fontSize * (captions.lineHeight - 1))}`,
      `enable='between(t\\,${start}\\,${end})'`
    ].join(":");
  });
}

function getCaptionDrawStyle(captions) {
  const borderColor = captions.borderColor || "#000000";
  const showBox = captions.box === true;

  if (captions.effect === "minimal") {
    return {
      fontColor:   captions.fontColor,
      borderColor,
      borderWidth: 2,
      shadow:      1,
      box:         false,
      boxColor:    captions.boxColor,
      boxOpacity:  0,
      boxBorder:   0,
    };
  }

  if (captions.effect === "highlight") {
    // highlight: box is always on — it's the core of the effect
    return {
      fontColor:   captions.fontColor,
      borderColor,
      borderWidth: 0,
      shadow:      0,
      box:         true,
      boxColor:    captions.accentColor,
      boxOpacity:  0.88,
      boxBorder:   18,
    };
  }

  if (captions.effect === "creator_bold") {
    return {
      fontColor:   captions.fontColor,
      borderColor,
      borderWidth: 5,
      shadow:      2,
      box:         showBox,
      boxColor:    captions.boxColor,
      boxOpacity:  0.62,
      boxBorder:   16,
    };
  }

  // appear / none — box off by default, user-controlled
  return {
    fontColor:   captions.fontColor,
    borderColor,
    borderWidth: 3,
    shadow:      2,
    box:         showBox,
    boxColor:    captions.boxColor,
    boxOpacity:  0.58,
    boxBorder:   14,
  };
}

function getFontSize(socialFormat) {
  if (socialFormat?.height >= 1920) return 78;
  if (socialFormat?.height >= 1350) return 68;
  if (socialFormat?.height >= 1080) return 58;
  return 52;
}

function getCaptionY(placement) {
  if (placement === "top") return "h*0.18";
  if (placement === "middle") return "(h-text_h)/2";
  return "h*0.70";
}

function formatCaptionText(text, textCase) {
  if (textCase === "upper") return text.toUpperCase();
  if (textCase === "lower") return text.toLowerCase();
  return text;
}

function escapeDrawTextPath(p) {
  return p.replace(/\\/g, "/").replace(/:/g, "\\:");
}

function escapeDrawTextText(text) {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/:/g, "\\:")
    .replace(/,/g, "\\,")
    .replace(/%/g, "\\%")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]");
}

function toFfmpegColor(hex) {
  return `0x${String(hex || "#ffffff").replace("#", "")}`;
}

// ── Combine helpers ───────────────────────────────────────────

export async function createGapSegment(outputPath, durationSeconds, width, height) {
  await runProcess(process.env.FFMPEG_BIN || "ffmpeg", [
    "-y",
    "-f", "lavfi", "-i", `color=c=black:size=${width}x${height}:rate=30`,
    "-f", "lavfi", "-i", "aevalsrc=0:c=stereo:s=44100",
    "-t", String(durationSeconds),
    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "28",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    outputPath
  ], { timeoutMs: 30000 });
}

export async function applyFadeToSegment(inputPath, outputPath, duration, fadeIn, fadeOut) {
  const vf = [];
  const af = [];
  if (fadeIn > 0) {
    vf.push(`fade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
    af.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
  }
  if (fadeOut > 0 && duration > fadeOut) {
    const st = (duration - fadeOut).toFixed(3);
    vf.push(`fade=t=out:st=${st}:d=${fadeOut.toFixed(3)}`);
    af.push(`afade=t=out:st=${st}:d=${fadeOut.toFixed(3)}`);
  }
  if (!vf.length) {
    await fs.copyFile(inputPath, outputPath);
    return;
  }
  await runProcess(process.env.FFMPEG_BIN || "ffmpeg", [
    "-y", "-i", inputPath,
    "-vf", vf.join(","),
    "-af", af.join(","),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    outputPath
  ], { timeoutMs: 120000 });
}

export async function concatVideoFiles(inputPaths, outputPath) {
  const listPath = `${outputPath}.concat.txt`;
  const lines = inputPaths.map(p => `file '${p.replace(/\\/g, "/").replace(/'/g, "\\'")}'`).join("\n");
  await fs.writeFile(listPath, lines, "utf8");
  try {
    await runProcess(process.env.FFMPEG_BIN || "ffmpeg", [
      "-y",
      "-f", "concat", "-safe", "0", "-i", listPath,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-movflags", "+faststart",
      outputPath
    ], { timeoutMs: Number(process.env.COMBINE_TIMEOUT_MS || 600000) });
  } finally {
    await fs.unlink(listPath).catch(() => {});
  }
}

// ── Split-screen compositor ───────────────────────────────────────

function computePixelCells(layoutType, colSizes, rowSizes, outputWidth, outputHeight) {
  const e = n => { const v = Math.round(n); return v % 2 === 0 ? v : v - 1; };
  const cTotal = colSizes.reduce((a, b) => a + b, 0);
  const rTotal = rowSizes.reduce((a, b) => a + b, 0);

  if (layoutType === "row") {
    let x = 0;
    return colSizes.map(s => { const w = e((s / cTotal) * outputWidth); const cell = { x, y: 0, w, h: e(outputHeight) }; x += w; return cell; });
  }
  if (layoutType === "col") {
    let y = 0;
    return rowSizes.map(s => { const h = e((s / rTotal) * outputHeight); const cell = { x: 0, y, w: e(outputWidth), h }; y += h; return cell; });
  }
  if (layoutType === "grid") {
    const cPixs = colSizes.map(s => e((s / cTotal) * outputWidth));
    const rPixs = rowSizes.map(s => e((s / rTotal) * outputHeight));
    const cells = [];
    let y = 0;
    for (const rh of rPixs) { let x = 0; for (const cw of cPixs) { cells.push({ x, y, w: cw, h: rh }); x += cw; } y += rh; }
    return cells;
  }
  if (layoutType === "feat-l") {
    const bigW = e((colSizes[0] / cTotal) * outputWidth);
    const smW = e(outputWidth) - bigW;
    const halfH = e(outputHeight / 2);
    return [{ x: 0, y: 0, w: bigW, h: e(outputHeight) }, { x: bigW, y: 0, w: smW, h: halfH }, { x: bigW, y: halfH, w: smW, h: e(outputHeight) - halfH }];
  }
  if (layoutType === "feat-r") {
    const smW = e((colSizes[0] / cTotal) * outputWidth);
    const bigW = e(outputWidth) - smW;
    const halfH = e(outputHeight / 2);
    return [{ x: 0, y: 0, w: smW, h: halfH }, { x: 0, y: halfH, w: smW, h: e(outputHeight) - halfH }, { x: smW, y: 0, w: bigW, h: e(outputHeight) }];
  }
  if (layoutType === "feat-t") {
    const bigH = e((rowSizes[0] / rTotal) * outputHeight);
    const smH = e(outputHeight) - bigH;
    const halfW = e(outputWidth / 2);
    return [{ x: 0, y: 0, w: e(outputWidth), h: bigH }, { x: 0, y: bigH, w: halfW, h: smH }, { x: halfW, y: bigH, w: e(outputWidth) - halfW, h: smH }];
  }
  if (layoutType === "feat-b") {
    const smH = e((rowSizes[0] / rTotal) * outputHeight);
    const bigH = e(outputHeight) - smH;
    const halfW = e(outputWidth / 2);
    return [{ x: 0, y: 0, w: halfW, h: smH }, { x: halfW, y: 0, w: e(outputWidth) - halfW, h: smH }, { x: 0, y: smH, w: e(outputWidth), h: bigH }];
  }
  return [{ x: 0, y: 0, w: e(outputWidth), h: e(outputHeight) }];
}

export async function splitVideosWithFfmpeg({ clipPaths, cells, layout, syncMode, outputWidth, outputHeight, outputPath }) {
  const n = clipPaths.length;
  const { type: layoutType = "row", colSizes = [50, 50], rowSizes = [100] } = layout || {};
  const pixelCells = computePixelCells(layoutType, colSizes, rowSizes, outputWidth, outputHeight);

  const inputArgs = clipPaths.flatMap(p => ["-i", p]);
  const filters = [];

  for (let i = 0; i < n; i++) {
    const { w, h } = pixelCells[i];
    const vol = cells[i]?.muted ? 0 : (Number(cells[i]?.volume) ?? 1.0);
    const fitMode = cells[i]?.fitMode || "contain";
    const resolvedCaptions = cells[i]?.resolvedCaptions;
    const clipDuration = Math.max(0.1, Number(cells[i]?.clip?.endTime ?? 0) - Number(cells[i]?.clip?.startTime ?? 0));

    let scaleFilter;
    if (fitMode === "cover") {
      scaleFilter = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1`;
    } else if (fitMode === "stretch") {
      scaleFilter = `scale=${w}:${h},setsar=1`;
    } else {
      scaleFilter = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`;
    }

    const captionFs = buildCaptionFilters(resolvedCaptions, { height: h }, clipDuration);
    const captionPart = captionFs.length ? `,${captionFs.join(",")}` : "";
    let vChain = `[${i}:v]${scaleFilter}${captionPart}`;
    let aChain = `[${i}:a]volume=${vol.toFixed(3)}`;

    if (syncMode === "staggered" && i > 0) {
      let offsetSec = 0;
      for (let j = 0; j < i; j++) {
        offsetSec += Math.max(0, Number(cells[j]?.clip?.endTime ?? 0) - Number(cells[j]?.clip?.startTime ?? 0));
      }
      if (offsetSec > 0) {
        vChain += `,tpad=start_duration=${offsetSec.toFixed(3)}:start_mode=add:color=black`;
        const delayMs = Math.round(offsetSec * 1000);
        aChain = `[${i}:a]adelay=${delayMs}|${delayMs},volume=${vol.toFixed(3)}`;
      }
    }

    filters.push(`${vChain}[v${i}]`);
    filters.push(`${aChain}[a${i}]`);
  }

  const vIn = Array.from({ length: n }, (_, i) => `[v${i}]`).join("");
  if (layoutType === "row") {
    filters.push(`${vIn}hstack=inputs=${n}[vout]`);
  } else if (layoutType === "col") {
    filters.push(`${vIn}vstack=inputs=${n}[vout]`);
  } else {
    const xLayout = pixelCells.map(c => `${c.x}_${c.y}`).join("|");
    filters.push(`${vIn}xstack=inputs=${n}:layout=${xLayout}[vout]`);
  }

  const aIn = Array.from({ length: n }, (_, i) => `[a${i}]`).join("");
  filters.push(`${aIn}amix=inputs=${n}:duration=longest:normalize=0[aout]`);

  await runProcess(process.env.FFMPEG_BIN || "ffmpeg", [
    "-y",
    ...inputArgs,
    "-filter_complex", filters.join(";\n"),
    "-map", "[vout]",
    "-map", "[aout]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-movflags", "+faststart",
    outputPath,
  ], { timeoutMs: Number(process.env.SPLIT_TIMEOUT_MS || 600000) });
}
