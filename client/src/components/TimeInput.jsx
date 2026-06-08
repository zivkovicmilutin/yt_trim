import { parseTimeInput, secondsToInput } from "../utils/time.js";

export function TimeInput({ label, value, onChange, disabled }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        value={secondsToInput(value)}
        onChange={(event) => onChange(parseTimeInput(event.target.value))}
        disabled={disabled}
        placeholder="00:00.000"
      />
    </label>
  );
}
