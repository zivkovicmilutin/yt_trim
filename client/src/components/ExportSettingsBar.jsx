import { Gauge, PanelsTopLeft, Wand2 } from "lucide-react";

const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
const qualities = ["360", "480", "720", "1080", "best"];
const socialPresets = [
  { value: "original", label: "Original" },
  { value: "instagram_post_square", label: "Instagram Post 1:1" },
  { value: "instagram_post_portrait", label: "Instagram Post 4:5" },
  { value: "instagram_story", label: "Instagram Story 9:16" },
  { value: "instagram_reel", label: "Instagram Reel 9:16" },
  { value: "tiktok", label: "TikTok 9:16" },
  { value: "youtube_shorts", label: "YouTube Shorts 9:16" },
  { value: "landscape", label: "Landscape 16:9" }
];
const fitModes = [
  { value: "crop", label: "Crop to fill" },
  { value: "pad", label: "Fit with padding" },
  { value: "stretch", label: "Stretch" }
];

export function ExportSettingsBar({
  disabled,
  speed,
  onSpeedChange,
  quality,
  onQualityChange,
  socialFormat,
  onSocialFormatChange
}) {
  return (
    <div className="export-settings-bar">
      <label className="field">
        <span><Gauge size={16} /> Playback speed</span>
        <select value={speed} onChange={(event) => onSpeedChange(Number(event.target.value))} disabled={disabled}>
          {speeds.map((option) => (
            <option key={option} value={option}>{option}x</option>
          ))}
        </select>
      </label>

      <label className="field">
        <span><Wand2 size={16} /> Output quality</span>
        <select value={quality} onChange={(event) => onQualityChange(event.target.value)} disabled={disabled}>
          {qualities.map((option) => (
            <option key={option} value={option}>{option === "best" ? "Best available" : `${option}p max`}</option>
          ))}
        </select>
      </label>

      <label className="field">
        <span><PanelsTopLeft size={16} /> Social format</span>
        <select
          value={socialFormat.preset}
          onChange={(event) => onSocialFormatChange({ ...socialFormat, preset: event.target.value })}
          disabled={disabled}
        >
          {socialPresets.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>

      <label className="field">
        <span><PanelsTopLeft size={16} /> Format fit</span>
        <select
          value={socialFormat.fit}
          onChange={(event) => onSocialFormatChange({ ...socialFormat, fit: event.target.value })}
          disabled={disabled}
        >
          {fitModes.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
