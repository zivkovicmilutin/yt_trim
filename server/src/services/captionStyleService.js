const allowedFonts   = new Set(["Arial", "Impact", "Verdana", "Tahoma", "Georgia"]);
const allowedEffects = new Set(["none", "appear", "highlight", "creator_bold", "minimal"]);
const allowedCases   = new Set(["upper", "lower", "normal"]);

export function resolveCaptionOptions(input, clipDuration = 0) {
  if (!input?.enabled) return { enabled: false };

  const text = typeof input.text === "string" ? input.text.trim() : "";
  const syncedLines = normalizeCaptionSegments(input.segments, clipDuration);
  if (!text && !syncedLines.length) return { enabled: false };

  const font = allowedFonts.has(input.font) ? input.font : "Arial";
  const effect = allowedEffects.has(input.effect) ? input.effect : "appear";
  const fontColor = normalizeColor(input.fontColor, effect === "creator_bold" ? "#ffe600" : "#ffffff");
  const accentColor = normalizeColor(input.accentColor, "#ff2d55");
  const boxColor = normalizeColor(input.boxColor, "#000000");
  const borderColor = normalizeColor(input.borderColor, "#000000");
  const placement = input.placement === "middle" ? "middle" : input.placement === "top" ? "top" : "bottom";
  const positionX = typeof input.positionX === "number" ? Math.min(100, Math.max(0, input.positionX)) : null;
  const positionY = typeof input.positionY === "number" ? Math.min(100, Math.max(0, input.positionY)) : null;
  const box          = input.box === true;
  const textCase     = allowedCases.has(input.textCase) ? input.textCase : "upper";
  const customFontId = typeof input.customFontId === "string" && input.customFontId ? input.customFontId : null;
  const letterSpacing = typeof input.letterSpacing === "number" ? Math.min(30, Math.max(-5, input.letterSpacing)) : 0;
  const lineHeight    = typeof input.lineHeight    === "number" ? Math.min(3,  Math.max(0.8, input.lineHeight))   : 1.2;

  return {
    enabled: true,
    lines: syncedLines.length ? syncedLines : buildCaptionLines(text, clipDuration),
    font,
    effect,
    fontColor,
    accentColor,
    boxColor,
    borderColor,
    placement,
    positionX,
    positionY,
    box,
    textCase,
    customFontId,
    letterSpacing,
    lineHeight,
  };
}

function normalizeCaptionSegments(segments, clipDuration) {
  if (!Array.isArray(segments)) return [];
  const safeDuration = Math.max(0, Number(clipDuration) || 0);

  return segments
    .map((segment) => ({
      text: typeof segment.text === "string" ? segment.text.trim().slice(0, 120) : "",
      start: Number(segment.start),
      end: Number(segment.end)
    }))
    .filter((segment) =>
      segment.text &&
      Number.isFinite(segment.start) &&
      Number.isFinite(segment.end) &&
      segment.start >= 0 &&
      segment.end > segment.start &&
      (!safeDuration || segment.start < safeDuration)
    )
    .map((segment) => ({
      ...segment,
      start: round(segment.start),
      end: round(safeDuration ? Math.min(segment.end, safeDuration) : segment.end)
    }))
    .slice(0, 80);
}

export function getCaptionStyleLabel(captions) {
  if (!captions?.enabled) return "no captions";
  return `${captions.effect} captions in ${captions.font}`;
}

function buildCaptionLines(text, clipDuration) {
  const rawLines = text
    .split(/\r?\n/)
    .flatMap((line) => wrapLine(line.trim(), 34))
    .filter(Boolean)
    .slice(0, 24);

  const lines = rawLines.length ? rawLines : [text.slice(0, 80)];
  const safeDuration = Math.max(0.5, Number(clipDuration) || lines.length * 2);
  const segment = safeDuration / lines.length;

  return lines.map((line, index) => ({
    text: line,
    start: round(index * segment),
    end: round(index === lines.length - 1 ? safeDuration : (index + 1) * segment)
  }));
}

function wrapLine(line, maxLength) {
  if (line.length <= maxLength) return [line];

  const chunks = [];
  let current = "";

  for (const word of line.split(/\s+/)) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxLength && current) {
      chunks.push(current);
      current = word;
    } else {
      current = next;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function normalizeColor(value, fallback) {
  if (typeof value !== "string") return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
