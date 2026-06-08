const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be"
]);

export function getYouTubeVideoId(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    if (!YOUTUBE_HOSTS.has(host)) return null;
    if (host === "youtu.be") return validId(parsed.pathname.split("/").filter(Boolean)[0]);
    if (parsed.pathname === "/watch") return validId(parsed.searchParams.get("v"));
    if (parsed.pathname.startsWith("/shorts/") || parsed.pathname.startsWith("/embed/")) {
      return validId(parsed.pathname.split("/").filter(Boolean)[1]);
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidYouTubeUrl(url) {
  return Boolean(getYouTubeVideoId(String(url || "").trim()));
}

export function validateTrimSelection(startTime, endTime, duration) {
  if (!duration) return { valid: false, message: "Load a video before exporting." };
  if (startTime >= endTime) return { valid: false, message: "Start time must be before end time." };
  if (endTime - startTime <= 0) return { valid: false, message: "Clip duration must be greater than zero." };
  if (endTime > duration) return { valid: false, message: "End time cannot exceed video duration." };
  return { valid: true };
}

function validId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{11}$/.test(value) ? value : null;
}
