import { Download, Eye, Timer } from "lucide-react";
import { TimeInput } from "./TimeInput.jsx";
import { formatDuration } from "../utils/time.js";

export function TrimControlPanel({
  metadata,
  currentTime,
  selection,
  validation,
  onSetStart,
  onSetEnd,
  onPreview,
  onExport,
  exporting,
}) {
  const disabled = !metadata || exporting;

  return (
    <aside className="control-panel">
      <div className="panel-title">
        <h2>Clip controls</h2>
        <span>{metadata ? formatDuration(metadata.duration) : "--:--"}</span>
      </div>

      {metadata ? (
        <div className="video-summary">
          {metadata.thumbnail ? <img src={metadata.thumbnail} alt="" /> : null}
          <div>
            <strong>{metadata.title}</strong>
            <span>Current time {formatDuration(currentTime)}</span>
          </div>
        </div>
      ) : null}

      <div className="button-row">
        <button disabled={disabled} onClick={onSetStart}>
          <Timer size={17} /> Set Start
        </button>
        <button disabled={disabled} onClick={onSetEnd}>
          <Timer size={17} /> Set End
        </button>
      </div>

      <div className="input-grid">
        <TimeInput
          label="Start"
          value={selection.startTime}
          onChange={selection.setStart}
          disabled={disabled}
        />
        <TimeInput
          label="End"
          value={selection.endTime}
          onChange={selection.setEnd}
          disabled={disabled}
        />
      </div>

      <div className="nudge-grid">
        <button disabled={disabled} onClick={() => selection.adjustStart(-0.1)}>Start -0.1s</button>
        <button disabled={disabled} onClick={() => selection.adjustStart(0.1)}>Start +0.1s</button>
        <button disabled={disabled} onClick={() => selection.adjustEnd(-0.1)}>End -0.1s</button>
        <button disabled={disabled} onClick={() => selection.adjustEnd(0.1)}>End +0.1s</button>
      </div>

      <div className="duration-card">
        <span>Selected clip length</span>
        <strong>{formatDuration(selection.duration)}</strong>
      </div>

      {!validation.valid ? <p className="validation-message">{validation.message}</p> : null}

      <button className="secondary-action" disabled={disabled || !validation.valid} onClick={onPreview}>
        <Eye size={18} /> Preview selected segment
      </button>
      <button
        className="primary-action"
        disabled={disabled || !validation.valid}
        onClick={onExport}
      >
        <Download size={18} /> {exporting ? "Exporting…" : "Export / Trim"}
      </button>
    </aside>
  );
}
