export function formatDuration(value) {
  const totalSeconds = Math.max(0, Number(value) || 0);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const millis = Math.floor((totalSeconds % 1) * 1000);

  const base = hours
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;

  return millis ? `${base}.${String(millis).padStart(3, "0")}` : base;
}

export function secondsToInput(value) {
  const totalSeconds = Math.max(0, Number(value) || 0);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const millis = Math.round((totalSeconds % 1) * 1000);

  if (hours) return `${hours}:${pad(minutes)}:${pad(seconds)}.${String(millis).padStart(3, "0")}`;
  return `${minutes}:${pad(seconds)}.${String(millis).padStart(3, "0")}`;
}

export function parseTimeInput(value) {
  const raw = String(value || "").trim();
  if (!raw) return 0;

  if (/^\d+(\.\d+)?$/.test(raw)) return Number(raw);

  const parts = raw.split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return 0;

  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function pad(value) {
  return String(value).padStart(2, "0");
}
