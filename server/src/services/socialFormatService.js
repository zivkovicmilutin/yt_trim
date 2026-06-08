export const socialFormatPresets = {
  original: {
    id: "original",
    label: "Original",
    width: null,
    height: null,
    fit: "original"
  },
  instagram_post_square: {
    id: "instagram_post_square",
    label: "Instagram Post Square",
    width: 1080,
    height: 1080,
    fit: "pad"
  },
  instagram_post_portrait: {
    id: "instagram_post_portrait",
    label: "Instagram Post Portrait",
    width: 1080,
    height: 1350,
    fit: "pad"
  },
  instagram_story: {
    id: "instagram_story",
    label: "Instagram Story",
    width: 1080,
    height: 1920,
    fit: "crop"
  },
  instagram_reel: {
    id: "instagram_reel",
    label: "Instagram Reel",
    width: 1080,
    height: 1920,
    fit: "crop"
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    width: 1080,
    height: 1920,
    fit: "crop"
  },
  youtube_shorts: {
    id: "youtube_shorts",
    label: "YouTube Shorts",
    width: 1080,
    height: 1920,
    fit: "crop"
  },
  landscape: {
    id: "landscape",
    label: "Landscape 16:9",
    width: 1920,
    height: 1080,
    fit: "pad"
  }
};

const allowedFits = new Set(["crop", "pad", "stretch", "original"]);

export function resolveSocialFormat(options = {}) {
  const preset = socialFormatPresets[options.preset] || socialFormatPresets.original;
  const requestedFit = typeof options.fit === "string" ? options.fit : preset.fit;
  const fit = allowedFits.has(requestedFit) ? requestedFit : preset.fit;

  return {
    ...preset,
    fit
  };
}

export function getSocialFormatLabel(format) {
  if (!format || format.id === "original") return "original dimensions";
  return `${format.label} ${format.width}x${format.height} (${format.fit})`;
}
