import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { formatDuration } from "../utils/time.js";

const API = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";

export function LocalVideoPlayer({ videoId, onReady, onError }) {
  const videoRef    = useRef(null);
  const [playing,   setPlaying]   = useState(false);
  const [current,   setCurrent]   = useState(0);
  const [duration,  setDuration]  = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoId) return;

    const adapter = {
      seekTo:          (t) => { video.currentTime = t; },
      getCurrentTime:  ()  => video.currentTime,
      playVideo:       ()  => video.play().catch(() => {}),
      pauseVideo:      ()  => video.pause(),
      getPlayerState:  ()  => (video.paused ? 2 : 1),
      setPlaybackRate: (r) => { video.playbackRate = r; },
    };

    function ready() {
      setDuration(video.duration || 0);
      onReady?.(adapter);
    }
    function onTimeUpdate()       { setCurrent(video.currentTime); }
    function onPlay()             { setPlaying(true); }
    function onPause()            { setPlaying(false); }
    function onLoadedMetadata()   { setDuration(video.duration || 0); }
    function onErr()              { onError?.("Video failed to load."); }

    if (video.readyState >= 3) {
      ready();
    } else {
      video.addEventListener("canplay", ready, { once: true });
    }

    video.addEventListener("timeupdate",     onTimeUpdate);
    video.addEventListener("play",           onPlay);
    video.addEventListener("pause",          onPause);
    video.addEventListener("loadedmetadata", onLoadedMetadata);
    video.addEventListener("error",          onErr);

    return () => {
      video.removeEventListener("canplay",        ready);
      video.removeEventListener("timeupdate",     onTimeUpdate);
      video.removeEventListener("play",           onPlay);
      video.removeEventListener("pause",          onPause);
      video.removeEventListener("loadedmetadata", onLoadedMetadata);
      video.removeEventListener("error",          onErr);
    };
  }, [videoId, onReady, onError]);

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (playing) v.pause(); else v.play().catch(() => {});
  }

  function restart() {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    v.play().catch(() => {});
  }

  function seekFromBar(e) {
    const v = videoRef.current;
    if (!v || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    v.currentTime = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration;
  }

  const pct = duration > 0 ? (current / duration) * 100 : 0;

  return (
    <div className="local-video-wrapper">
      <video
        ref={videoRef}
        src={`${API}/api/video/preview/${videoId}`}
        className="local-video"
        preload="metadata"
        playsInline
      />

      <div className="lvc">
        <button className="lvc-btn" onClick={restart} title="Restart" type="button">
          <RotateCcw size={14} />
        </button>

        <button className="lvc-play" onClick={togglePlay} type="button">
          {playing ? <Pause size={17} /> : <Play size={17} />}
        </button>

        <div className="lvc-bar" onClick={seekFromBar}>
          <div className="lvc-fill" style={{ width: `${pct}%` }} />
          <div className="lvc-thumb" style={{ left: `${pct}%` }} />
        </div>

        <span className="lvc-time">
          {formatDuration(current)} / {formatDuration(duration)}
        </span>
      </div>
    </div>
  );
}
