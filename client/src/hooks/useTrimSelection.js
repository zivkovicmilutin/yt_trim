import { useMemo, useState } from "react";

export function useTrimSelection(duration) {
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(0);

  const api = useMemo(() => {
    function clamp(value) {
      const number = Number(value);
      if (!Number.isFinite(number)) return 0;
      return Math.min(Math.max(number, 0), duration || Number.MAX_SAFE_INTEGER);
    }

    return {
      startTime,
      endTime,
      duration: Math.max(0, endTime - startTime),
      setStart: (value) => setStartTime(roundTime(clamp(value))),
      setEnd: (value) => setEndTime(roundTime(clamp(value))),
      adjustStart: (delta) => setStartTime((value) => roundTime(clamp(value + delta))),
      adjustEnd: (delta) => setEndTime((value) => roundTime(clamp(value + delta))),
      reset: (start, end) => {
        setStartTime(roundTime(clamp(start)));
        setEndTime(roundTime(clamp(end)));
      }
    };
  }, [duration, endTime, startTime]);

  return api;
}

function roundTime(value) {
  return Math.round(value * 1000) / 1000;
}
