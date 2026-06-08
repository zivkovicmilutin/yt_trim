const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be"
]);

function getYouTubeVideoId(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    if (!YOUTUBE_HOSTS.has(host)) return null;

    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return isLikelyVideoId(id) ? id : null;
    }

    if (parsed.pathname === "/watch") {
      const id = parsed.searchParams.get("v");
      return isLikelyVideoId(id) ? id : null;
    }

    if (parsed.pathname.startsWith("/shorts/") || parsed.pathname.startsWith("/embed/")) {
      const id = parsed.pathname.split("/").filter(Boolean)[1];
      return isLikelyVideoId(id) ? id : null;
    }

    return null;
  } catch {
    return null;
  }
}

function isValidYouTubeUrl(url) {
  return typeof url === "string" && Boolean(getYouTubeVideoId(url.trim()));
}

function isLikelyVideoId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{11}$/.test(value);
}

function normalizeTime(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}

function validateTrimRange(startTime, endTime, duration, maxClipDurationSeconds = 600) {
  const start = normalizeTime(startTime);
  const end = normalizeTime(endTime);
  const videoDuration = normalizeTime(duration);

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return { valid: false, message: "Start and end times must be valid numbers." };
  }

  if (start < 0 || end < 0) {
    return { valid: false, message: "Start and end times cannot be negative." };
  }

  if (start >= end) {
    return { valid: false, message: "Start time must be before end time." };
  }

  if (end - start <= 0) {
    return { valid: false, message: "Clip duration must be greater than zero." };
  }

  if (Number.isFinite(videoDuration) && end > videoDuration) {
    return { valid: false, message: "End time cannot exceed video duration." };
  }

  if (end - start > maxClipDurationSeconds) {
    return {
      valid: false,
      message: `Clip duration cannot exceed ${maxClipDurationSeconds} seconds.`
    };
  }

  return { valid: true };
}

module.exports = {
  getYouTubeVideoId,
  isValidYouTubeUrl,
  validateTrimRange
};
