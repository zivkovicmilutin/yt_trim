import { spawn } from "node:child_process";
import { createHttpError } from "./httpError.js";

export function runProcess(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      shell: false,
      windowsHide: true,
      ...(options.env ? { env: { ...process.env, ...options.env } } : {}),
    });

    const timeoutMs = options.timeoutMs || 120000;
    let stdout = "";
    let stderr = "";

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(createHttpError(504, `${command} timed out.`));
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr += text;
      const name = shortName(command);
      text.split(/\r?\n/).forEach((line) => {
        const trimmed = line.trim();
        if (shouldLog(name, trimmed)) console.log(`[${name}] ${trimmed}`);
      });
    });

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(createHttpError(500, `${command} is not available. Install it or configure its path.`));
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }

      reject(createHttpError(502, summarizeProcessFailure(command, stderr)));
    });
  });
}

function shortName(command) {
  return command.split(/[/\\]/).pop().replace(/\.exe$/i, "");
}

function shouldLog(name, line) {
  if (!line) return false;

  if (name === "whisper") {
    // Show segment lines, language detection, model loading — skip warnings/progress bars
    if (line.includes("UserWarning") || line.includes("warnings.warn")) return false;
    if (line.includes("FP16") || line.includes("FP32"))  return false;
    if (/^\d+%\|/.test(line)) return false; // tqdm progress bar
    if (/^\s*$/.test(line)) return false;
    return true;
  }

  if (name === "ffmpeg") {
    // Only show the one-line progress summary (size= time= bitrate= speed=)
    if (/size=\s*\d+/.test(line) || /time=[\d:]+/.test(line)) return true;
    // Show errors
    if (/error|invalid|failed|no such/i.test(line)) return true;
    return false;
  }

  // yt-dlp: show download progress and errors, skip verbose info
  if (name === "yt-dlp") {
    if (/\[download\]/.test(line)) return true;
    if (/error|warning/i.test(line)) return true;
    return false;
  }

  return true;
}

function summarizeProcessFailure(command, stderr) {
  const message = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-3)
    .join(" ");

  return message || `${command} failed.`;
}
