import { formatDuration } from "../utils/time.js";

export function TimelineControls({
  duration,
  currentTime,
  startTime,
  endTime,
  onSeek,
  onStartChange,
  onEndChange
}) {
  return (
    <div className="timeline-panel">
      <div className="timeline-labels">
        <span>{formatDuration(currentTime)}</span>
        <span>{formatDuration(duration)}</span>
      </div>
      <input
        type="range"
        min="0"
        max={duration}
        step="0.1"
        value={Math.min(currentTime, duration)}
        onChange={(event) => onSeek(Number(event.target.value))}
        aria-label="Seek video"
      />
      <div className="range-row">
        <label>
          Start
          <input
            type="range"
            min="0"
            max={duration}
            step="0.1"
            value={Math.min(startTime, duration)}
            onChange={(event) => onStartChange(Number(event.target.value))}
          />
        </label>
        <label>
          End
          <input
            type="range"
            min="0"
            max={duration}
            step="0.1"
            value={Math.min(endTime, duration)}
            onChange={(event) => onEndChange(Number(event.target.value))}
          />
        </label>
      </div>
    </div>
  );
}
