import fs from "node:fs/promises";
import path from "node:path";

export async function ensureTempDir() {
  await fs.mkdir(getTempDir(), { recursive: true });
}

export async function ensureFontDir() {
  await fs.mkdir(getFontDir(), { recursive: true });
}

export function getFontPath(fontId, ext) {
  return path.join(getFontDir(), `${fontId}.${ext}`);
}

export async function resolveFontFile(fontId) {
  if (!fontId) return null;
  const dir = getFontDir();
  for (const ext of ["ttf", "otf", "woff", "woff2"]) {
    const p = path.join(dir, `${fontId}.${ext}`);
    try { await fs.access(p); return p; } catch { /* not this ext */ }
  }
  return null;
}

function getFontDir() {
  return path.join(getTempDir(), "fonts");
}

export function createTempPaths(id) {
  const tempDir = getTempDir();
  return {
    input: path.join(tempDir, `${id}-source.mp4`),
    output: path.join(tempDir, `${id}-clip.mp4`),
    audio: path.join(tempDir, `${id}-audio.wav`),
    transcriptDir: path.join(tempDir, `${id}-transcript`)
  };
}

export async function cleanupFiles(files) {
  const candidates = new Set();

  for (const file of files) {
    if (!file) continue;
    candidates.add(file);

    const entries = await listTempFiles();
    const siblingPrefix = path.basename(file).replace(path.extname(file), "");
    for (const entry of entries) {
      if (entry.startsWith(siblingPrefix)) candidates.add(path.join(getTempDir(), entry));
    }
  }

  await Promise.all(
    [...candidates].map(async (file) => {
      try {
        const resolved = path.resolve(file);
        if (resolved.startsWith(getTempDir())) await fs.rm(resolved, { force: true, recursive: true });
      } catch {
        // Cleanup should never hide the original export error.
      }
    })
  );
}

async function listTempFiles() {
  try {
    return await fs.readdir(getTempDir());
  } catch {
    return [];
  }
}

export function getTempDir() {
  return path.resolve(process.cwd(), process.env.TEMP_DIR || "./temp");
}

export function getUploadedVideoPath(videoId) {
  const safe = path.basename(videoId);
  return path.join(getTempDir(), safe);
}
