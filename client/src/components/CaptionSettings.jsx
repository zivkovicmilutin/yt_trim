import { LoaderCircle, Mic, Palette, Type, Wand2 } from "lucide-react";

const captionEffects = [
  { value: "appear", label: "Appear line-by-line" },
  { value: "highlight", label: "Viral highlight" },
  { value: "creator_bold", label: "Bold creator" },
  { value: "minimal", label: "Minimal clean" },
  { value: "none", label: "Classic subtitles" }
];
const captionFonts = ["Arial", "Impact", "Verdana", "Tahoma", "Georgia"];

export function CaptionSettings({ disabled, captions, onCaptionsChange, onGenerate, generating }) {
  const fieldsDisabled = disabled || !captions.enabled;

  function update(patch) {
    onCaptionsChange({ ...captions, ...patch });
  }

  return (
    <div className="caption-editor">
      <label className="caption-toggle">
        <input
          checked={captions.enabled}
          disabled={disabled}
          type="checkbox"
          onChange={(event) => update({ enabled: event.target.checked })}
        />
        <span><Type size={17} /> Burn captions into video</span>
      </label>
      <label className="field">
        <span>Caption lines</span>
        <textarea
          value={captions.text}
          disabled={fieldsDisabled}
          rows="4"
          onChange={(event) => update({ text: event.target.value, segments: [] })}
          placeholder="Write one caption phrase per line, or generate speech-synced captions from the selected clip."
        />
      </label>
      <div className="caption-actions">
        <button className="secondary-action" disabled={fieldsDisabled || generating} onClick={onGenerate} type="button">
          {generating ? <LoaderCircle className="spin" size={17} /> : <Mic size={17} />}
          Generate speech-synced captions
        </button>
        {captions.segments?.length ? <span>{captions.segments.length} synced segments</span> : null}
      </div>
      <div className="input-grid">
        <label className="field">
          <span><Wand2 size={16} /> Effect</span>
          <select value={captions.effect} disabled={fieldsDisabled} onChange={(event) => update({ effect: event.target.value })}>
            {captionEffects.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span><Type size={16} /> Font</span>
          <select value={captions.font} disabled={fieldsDisabled} onChange={(event) => update({ font: event.target.value })}>
            {captionFonts.map((font) => (
              <option key={font} value={font}>{font}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="input-grid">
        <label className="field">
          <span><Palette size={16} /> Text</span>
          <input
            disabled={fieldsDisabled}
            type="color"
            value={captions.fontColor}
            onChange={(event) => update({ fontColor: event.target.value })}
          />
        </label>
        <label className="field">
          <span><Palette size={16} /> Accent</span>
          <input
            disabled={fieldsDisabled}
            type="color"
            value={captions.accentColor}
            onChange={(event) => update({ accentColor: event.target.value })}
          />
        </label>
      </div>
      <label className="field">
        <span>Placement</span>
        <select value={captions.placement} disabled={fieldsDisabled} onChange={(event) => update({ placement: event.target.value })}>
          <option value="bottom">Lower safe zone</option>
          <option value="middle">Center</option>
          <option value="top">Top</option>
        </select>
      </label>
    </div>
  );
}
