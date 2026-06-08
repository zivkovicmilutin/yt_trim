import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowUp, Check, Download,
  Film, LoaderCircle, Pause, Play, RotateCcw, Scissors, Trash2, Type, Youtube,
} from "lucide-react";
import { startCombineJob, fetchCombineJob, downloadCombineJob } from "../services/api.js";
import { formatDuration } from "../utils/time.js";

const API = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";
const QUEUE_KEY = "combineQueue";
const SOCIAL_PRESETS = [
  { value: "original",              label: "Original" },
  { value: "tiktok",                label: "TikTok / Reels  9:16" },
  { value: "youtube_shorts",        label: "YouTube Shorts  9:16" },
  { value: "instagram_story",       label: "Instagram Story  9:16" },
  { value: "instagram_post_square", label: "Instagram Square  1:1" },
  { value: "landscape",             label: "Landscape  16:9" },
];

function readQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch { return []; }
}

function extractYouTubeId(url) {
  const m = String(url || "").match(/(?:v=|youtu\.be\/|\/embed\/)([A-Za-z0-9_-]{11})/);
  return m?.[1] ?? null;
}

// ── Sequential preview player ──────────────────────────────────
function CombinePreviewPlayer({ clips, transitions, startClipRef }) {
  const [clipIdx,   setClipIdx]   = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [gapActive, setGapActive] = useState(false);
  const [curTime,   setCurTime]   = useState(0);

  const videoRef    = useRef(null);
  const ytPlayerRef = useRef(null);
  const ytDivId     = useRef(`yt-csp-${Math.random().toString(36).slice(2, 8)}`);
  const gapTimer    = useRef(null);
  const advanceRef  = useRef(null);   // always-current version of advanceClip
  const clipIdxRef  = useRef(-1);
  const clipsRef    = useRef(clips);
  const transRef    = useRef(transitions);

  // Keep refs in sync with props/state
  useEffect(() => { clipsRef.current = clips; }, [clips]);
  useEffect(() => { transRef.current = transitions; }, [transitions]);
  useEffect(() => { clipIdxRef.current = clipIdx; }, [clipIdx]);

  // Stop playback when clip list is reordered or a clip removed
  useEffect(() => {
    clipsRef.current = clips;
    if (clipIdxRef.current >= 0) {
      if (gapTimer.current) clearTimeout(gapTimer.current);
      videoRef.current?.pause();
      ytPlayerRef.current?.pauseVideo?.();
      setIsPlaying(false);
      setClipIdx(-1);
      setGapActive(false);
    }
  }, [clips]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load YouTube IFrame API once (only if there are YT clips)
  useEffect(() => {
    const hasYT = clips.some(c => c.source === "youtube");
    if (!hasYT) return;

    function createPlayer() {
      if (ytPlayerRef.current) return;
      ytPlayerRef.current = new window.YT.Player(ytDivId.current, {
        height: "100%", width: "100%",
        videoId: "",
        playerVars: { playsinline: 1, controls: 0, rel: 0, modestbranding: 1 },
        events: {
          onStateChange: (e) => {
            if (e.data === window.YT?.PlayerState?.ENDED) advanceRef.current?.();
          },
        },
      });
    }

    if (window.YT?.Player) {
      createPlayer();
    } else {
      if (!document.querySelector('script[src*="iframe_api"]')) {
        const s = document.createElement("script");
        s.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(s);
      }
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev?.(); createPlayer(); };
    }

    return () => { ytPlayerRef.current?.destroy?.(); ytPlayerRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── startClip ────────────────────────────────────────────────
  const startClip = useCallback((idx) => {
    const all = clipsRef.current;
    if (idx < 0 || idx >= all.length) { setIsPlaying(false); setClipIdx(-1); return; }
    const clip = all[idx];

    if (gapTimer.current) clearTimeout(gapTimer.current);
    setGapActive(false);
    setClipIdx(idx);
    setCurTime(clip.startTime);

    if (clip.source === "local") {
      const v = videoRef.current;
      if (!v) return;
      const nextSrc = `${API}/api/video/preview/${clip.videoId}`;
      if (v.src !== nextSrc) v.src = nextSrc;
      v.currentTime = clip.startTime;
      v.play().catch(() => {});
    } else {
      const ytId = extractYouTubeId(clip.url);
      if (ytId) ytPlayerRef.current?.loadVideoById?.({ videoId: ytId, startSeconds: clip.startTime });
    }
    setIsPlaying(true);
  }, []);

  // Expose startClip so ClipCards can seek
  useEffect(() => { if (startClipRef) startClipRef.current = startClip; }, [startClip, startClipRef]);

  // ── advanceClip ──────────────────────────────────────────────
  const advanceClip = useCallback(() => {
    const idx    = clipIdxRef.current;
    const all    = clipsRef.current;
    const trans  = transRef.current;
    if (gapTimer.current) clearTimeout(gapTimer.current);

    const nextIdx = idx + 1;
    if (nextIdx >= all.length) { setIsPlaying(false); setClipIdx(-1); return; }

    const t = trans[idx] ?? { type: "cut" };
    if (t.type === "gap" || t.type === "fade") {
      const ms = Math.max(100, (Number(t.duration) || 0.5) * 1000);
      videoRef.current?.pause();
      ytPlayerRef.current?.pauseVideo?.();
      setGapActive(true);
      gapTimer.current = setTimeout(() => { setGapActive(false); startClip(nextIdx); }, ms);
    } else {
      startClip(nextIdx);
    }
  }, [startClip]);

  useEffect(() => { advanceRef.current = advanceClip; }, [advanceClip]);

  // ── Progress tracking ────────────────────────────────────────
  useEffect(() => {
    if (!isPlaying || clipIdx < 0) return;
    const clip = clipsRef.current[clipIdx];
    if (!clip) return;

    const id = setInterval(() => {
      const t = clip.source === "local"
        ? (videoRef.current?.currentTime ?? 0)
        : (ytPlayerRef.current?.getCurrentTime?.() ?? 0);
      setCurTime(t);
      if (t >= clip.endTime) { clearInterval(id); advanceRef.current?.(); }
    }, 200);

    return () => clearInterval(id);
  }, [isPlaying, clipIdx]);

  // ── Controls ─────────────────────────────────────────────────
  function togglePlay() {
    if (isPlaying) {
      videoRef.current?.pause();
      ytPlayerRef.current?.pauseVideo?.();
      if (gapTimer.current) { clearTimeout(gapTimer.current); gapTimer.current = null; setGapActive(false); }
      setIsPlaying(false);
    } else {
      if (clipIdx >= 0 && clipIdx < clipsRef.current.length) {
        const clip = clipsRef.current[clipIdx];
        if (clip.source === "local") videoRef.current?.play().catch(() => {});
        else ytPlayerRef.current?.playVideo?.();
        setIsPlaying(true);
      } else {
        startClip(0);
      }
    }
  }

  function restart() {
    if (gapTimer.current) clearTimeout(gapTimer.current);
    videoRef.current?.pause();
    ytPlayerRef.current?.pauseVideo?.();
    setGapActive(false);
    setIsPlaying(false);
    setClipIdx(-1);
    setTimeout(() => startClip(0), 40);
  }

  // ── Timeline ─────────────────────────────────────────────────
  const clipDurs = clips.map(c => c.endTime - c.startTime);
  const gapDurs  = transitions.map((t, i) =>
    i < clips.length - 1 && (t?.type === "gap" || t?.type === "fade")
      ? (Number(t.duration) || 0.5) : 0
  );
  const total = clipDurs.reduce((s, d) => s + d, 0) + gapDurs.reduce((s, d) => s + d, 0);

  let elapsed = 0;
  for (let i = 0; i < clipIdx && i < clips.length; i++) {
    elapsed += clipDurs[i];
    if (i < gapDurs.length) elapsed += gapDurs[i];
  }
  if (clipIdx >= 0 && clips[clipIdx]) {
    elapsed += Math.max(0, curTime - clips[clipIdx].startTime);
  }
  if (gapActive) elapsed = Math.min(elapsed + (transitions[clipIdx]?.duration || 0.5), total);
  const overallPct = total > 0 ? Math.min(100, (elapsed / total) * 100) : 0;

  const curClip   = clipIdx >= 0 ? clips[clipIdx] : null;
  const showLocal = !gapActive && curClip?.source === "local";
  const showYT    = !gapActive && curClip?.source === "youtube";

  return (
    <div className="csp">
      {/* Screen */}
      <div className="csp-screen">
        <video
          ref={videoRef}
          className={`csp-media${showLocal ? " is-active" : ""}`}
          playsInline
          onEnded={advanceClip}
        />
        {/* Outer wrapper keeps csp-media CSS; inner div is replaced by the YT iframe */}
        <div className={`csp-media${showYT ? " is-active" : ""}`}>
          <div id={ytDivId.current} style={{ width: "100%", height: "100%" }} />
        </div>
        {gapActive && <div className="csp-gap" />}
        {clipIdx < 0 && !gapActive && (
          <div className="csp-idle">
            <button className="csp-play-btn" onClick={restart} type="button" disabled={clips.length < 2}>
              <Play size={22} />
              <span>{clips.length >= 2 ? "Preview combined video" : "Add at least 2 clips"}</span>
            </button>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="csp-controls">
        <button className="csp-ctrl" onClick={togglePlay} disabled={clips.length < 1} type="button">
          {isPlaying ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button className="csp-ctrl" onClick={restart} disabled={clips.length < 1} title="Restart" type="button">
          <RotateCcw size={15} />
        </button>
        <div className="csp-bar">
          <div className="csp-fill" style={{ width: `${overallPct}%` }} />
        </div>
        <span className="csp-label">
          {clipIdx >= 0
            ? `${clipIdx + 1} / ${clips.length}`
            : `${clips.length} clip${clips.length !== 1 ? "s" : ""}`}
        </span>
      </div>

      {/* Segment timeline — click to seek to clip */}
      <div className="csp-timeline">
        {clips.map((clip, idx) => {
          const w    = total > 0 ? (clipDurs[idx] / total) * 100 : 100 / clips.length;
          const gapW = total > 0 && gapDurs[idx] > 0 ? (gapDurs[idx] / total) * 100 : 0;
          return (
            <div key={clip.queueId} className="csp-seg-group" style={{ flex: `${w + gapW} 0 0` }}>
              <div
                className={`csp-seg${idx === clipIdx ? " is-active" : ""}`}
                style={{ flex: `${w} 0 0` }}
                onClick={() => startClip(idx)}
                title={`${clip.title} — click to jump here`}
              />
              {gapW > 0 && <div className="csp-seg-gap" style={{ flex: `${gapW} 0 0` }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Transition selector ────────────────────────────────────────
function TransitionSlot({ value, onChange }) {
  const type = value?.type ?? "cut";
  const dur  = value?.duration ?? 0.5;
  return (
    <div className="trans-slot">
      <div className="trans-line" />
      <div className="trans-picker">
        <select className="trans-select" value={type}
          onChange={e => onChange({ type: e.target.value, duration: dur })}>
          <option value="cut">✂ Cut</option>
          <option value="gap">⬛ Gap (black)</option>
          <option value="fade">◐ Fade to black</option>
        </select>
        {(type === "gap" || type === "fade") && (
          <label className="trans-dur">
            <input type="range" min={0.1} max={1.5} step={0.1} value={dur}
              onChange={e => onChange({ type, duration: Number(e.target.value) })} />
            <span>{dur.toFixed(1)}s</span>
          </label>
        )}
      </div>
      <div className="trans-line" />
    </div>
  );
}

// ── Clip card ──────────────────────────────────────────────────
function ClipCard({ clip, idx, total, isActive, onSeek, onMoveUp, onMoveDown, onRemove, onEditCaptions }) {
  const dur = clip.endTime - clip.startTime;
  const hasCaptions = !!(clip.captions?.enabled && clip.captions?.segments?.length);
  return (
    <div className={`comb-clip${isActive ? " is-preview" : ""}`} onClick={onSeek}>
      <div className="comb-clip-num">{idx + 1}</div>
      <div className="comb-clip-icon">
        {clip.source === "youtube" ? <Youtube size={16} /> : <Film size={16} />}
      </div>
      <div className="comb-clip-info">
        <div className="comb-clip-title">{clip.title}</div>
        <div className="comb-clip-meta">
          {formatDuration(clip.startTime)} – {formatDuration(clip.endTime)}
          &nbsp;·&nbsp;{formatDuration(dur)}
        </div>
        {hasCaptions && <span className="comb-cap-badge">captions ✓</span>}
      </div>
      <div className="comb-clip-actions" onClick={e => e.stopPropagation()}>
        <button className="comb-btn" onClick={onEditCaptions} title="Edit captions" type="button">
          <Type size={14} />
        </button>
        <button className="comb-btn" onClick={onMoveUp} disabled={idx === 0} title="Move up" type="button">
          <ArrowUp size={14} />
        </button>
        <button className="comb-btn" onClick={onMoveDown} disabled={idx === total - 1} title="Move down" type="button">
          <ArrowDown size={14} />
        </button>
        <button className="comb-btn comb-btn-del" onClick={onRemove} title="Remove" type="button">
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────
export function CombineEditorPage() {
  const [clips,       setClips]       = useState(readQueue);
  const [transitions, setTransitions] = useState(() =>
    clips.length > 1 ? Array(clips.length - 1).fill(null).map(() => ({ type: "cut", duration: 0.5 })) : []
  );
  const [socialPreset, setSocialPreset] = useState("original");
  const [socialFit,    setSocialFit]    = useState("crop");
  const [activeClipIdx, setActiveClipIdx] = useState(-1);
  const [job,          setJob]          = useState(null);
  const [exporting,    setExporting]    = useState(false);
  const [done,         setDone]         = useState(false);
  const [error,        setError]        = useState("");

  const startClipRef = useRef(null); // populated by CombinePreviewPlayer

  // Sync new clips when window regains focus
  useEffect(() => {
    function onFocus() {
      const latest = readQueue();
      setClips(prev => {
        const existing = new Set(prev.map(c => c.queueId));
        const newOnes  = latest.filter(c => !existing.has(c.queueId));
        if (!newOnes.length) return prev;
        setTransitions(t => [...t, ...newOnes.map(() => ({ type: "cut", duration: 0.5 }))]);
        return [...prev, ...newOnes];
      });
    }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  // Pick up caption configs saved by the caption editor window
  useEffect(() => {
    function onStorage(e) {
      if (!e.key?.startsWith("combine_cap_")) return;
      const queueId = e.key.slice("combine_cap_".length);
      try {
        const data = JSON.parse(e.newValue || "null");
        if (!data) return;
        setClips(prev => prev.map(c => c.queueId === queueId ? { ...c, captions: data } : c));
      } catch { /* ignore */ }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function moveClip(idx, dir) {
    const next  = [...clips];
    const other = idx + dir;
    if (other < 0 || other >= next.length) return;
    [next[idx], next[other]] = [next[other], next[idx]];
    setClips(next);
  }

  function removeClip(idx) {
    setClips(prev => prev.filter((_, i) => i !== idx));
    setTransitions(prev => {
      if (!prev.length) return prev;
      return prev.filter((_, i) => i !== Math.min(idx, prev.length - 1));
    });
  }

  function openCaptionEditor(clip) {
    const params = new URLSearchParams({
      start: clip.startTime, end: clip.endTime, title: clip.title,
      quality: clip.quality || "720", socialPreset, socialFit,
      combineQueueId: clip.queueId,
    });
    if (clip.source === "local") {
      params.set("localVideoId", clip.videoId);
    } else {
      params.set("url", clip.url);
      params.set("videoId", clip.youtubeVideoId || "");
    }
    window.open(`/caption-editor?${params}`, "_blank", "width=1300,height=860,noopener");
  }

  async function handleCombine() {
    setError("");
    setDone(false);
    if (clips.length < 2) { setError("Add at least 2 clips to combine."); return; }
    setExporting(true);
    try {
      const j = await startCombineJob({
        clips: clips.map(c => ({
          source: c.source, videoId: c.videoId || null, url: c.url || null,
          title: c.title, startTime: c.startTime, endTime: c.endTime,
          quality: c.quality || "720", captions: c.captions || null,
        })),
        transitions,
        socialFormat: { preset: socialPreset, fit: socialFit },
      });
      setJob(j);
      let cur = j;
      while (cur.status !== "completed" && cur.status !== "failed") {
        await new Promise(r => setTimeout(r, 1200));
        cur = await fetchCombineJob(j.id);
        setJob(cur);
      }
      if (cur.status === "failed") throw new Error(cur.error || "Combine failed.");
      const blob = await downloadCombineJob(cur.id);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "combined-video.mp4";
      a.click();
      URL.revokeObjectURL(a.href);
      setJob(null);
      setDone(true);
      setTimeout(() => setDone(false), 3000);
    } catch (e) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="combine-shell">
      {/* Header */}
      <header className="combine-header">
        <button className="editor-back" onClick={() => window.close()} type="button">
          <ArrowLeft size={16} /> Close
        </button>
        <div className="combine-header-title">
          <Scissors size={18} />
          <span>Combine Editor</span>
          <span className="combine-count">{clips.length} clip{clips.length !== 1 ? "s" : ""}</span>
        </div>
        <button
          className={`primary-action${done ? " is-done" : ""}`}
          onClick={handleCombine}
          disabled={exporting || clips.length < 2}
          type="button"
        >
          {exporting ? <><LoaderCircle className="spin" size={16} /> Combining…</>
           : done     ? <><Check size={16} /> Saved!</>
           :             <><Download size={16} /> Combine &amp; Download</>}
        </button>
      </header>

      {error && <div className="error-banner">{error}</div>}

      {job && (
        <div className="combine-progress-bar-wrap">
          <div className="combine-progress-label">
            <span>{job.phase}</span><span>{job.progress}%</span>
          </div>
          <div className="combine-progress-track">
            <div className="combine-progress-fill" style={{ width: `${job.progress}%` }} />
          </div>
          <div className="combine-progress-msg">{job.message}</div>
        </div>
      )}

      <div className="combine-body">
        {/* Left: clip list */}
        <div className="combine-clips-panel">
          <div className="combine-panel-head">Clips &amp; Transitions</div>
          {clips.length === 0 && (
            <div className="combine-empty">
              No clips yet. Go back to the main window, set a trim selection, and click
              &ldquo;Add to Queue&rdquo;.
            </div>
          )}
          <div className="combine-clip-list">
            {clips.map((clip, idx) => (
              <div key={clip.queueId}>
                <ClipCard
                  clip={clip}
                  idx={idx}
                  total={clips.length}
                  isActive={activeClipIdx === idx}
                  onSeek={() => { setActiveClipIdx(idx); startClipRef.current?.(idx); }}
                  onMoveUp={() => moveClip(idx, -1)}
                  onMoveDown={() => moveClip(idx, 1)}
                  onRemove={() => removeClip(idx)}
                  onEditCaptions={() => openCaptionEditor(clip)}
                />
                {idx < clips.length - 1 && (
                  <TransitionSlot
                    value={transitions[idx]}
                    onChange={v => setTransitions(prev => prev.map((t, i) => i === idx ? v : t))}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right: sequential preview + settings */}
        <div className="combine-right-panel">
          <div className="combine-panel-head">Preview</div>

          <CombinePreviewPlayer
            clips={clips}
            transitions={transitions}
            startClipRef={startClipRef}
          />

          <div className="combine-panel-head" style={{ marginTop: 16 }}>Output Format</div>
          <div className="combine-settings-grid">
            <label className="field">
              <span>Format</span>
              <select value={socialPreset} onChange={e => setSocialPreset(e.target.value)}>
                {SOCIAL_PRESETS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </label>
            {socialPreset !== "original" && (
              <label className="field">
                <span>Fit</span>
                <select value={socialFit} onChange={e => setSocialFit(e.target.value)}>
                  <option value="crop">Crop</option>
                  <option value="pad">Pad (letterbox)</option>
                  <option value="stretch">Stretch</option>
                </select>
              </label>
            )}
          </div>

          <div className="combine-hint">
            Click a clip on the left to jump to it. Hit ▶ to play all clips in sequence
            — gaps and fades are simulated in the preview. The final combined video is rendered
            by ffmpeg on export.
          </div>
        </div>
      </div>
    </div>
  );
}
