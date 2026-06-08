import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowLeft, Check, Download, LoaderCircle,
  Mic, Move, Pause, Play, RotateCcw, Type, Upload
} from "lucide-react";
import {
  transcribeCaptions,
  startTrimJob,
  fetchTrimJob,
  downloadTrimJob,
  uploadFont,
} from "../services/api.js";
import { useYouTubePlayer } from "../hooks/useYouTubePlayer.js";
import { formatDuration } from "../utils/time.js";

const FONTS = [
  { value: "Impact",              label: "Impact" },
  { value: "'Bebas Neue'",        label: "Bebas Neue" },
  { value: "'Anton'",             label: "Anton" },
  { value: "'Oswald'",            label: "Oswald" },
  { value: "'Bangers'",           label: "Bangers" },
  { value: "'Montserrat'",        label: "Montserrat" },
  { value: "'Permanent Marker'",  label: "Permanent Marker" },
  { value: "Arial",               label: "Arial" },
  { value: "Verdana",             label: "Verdana" },
  { value: "Georgia",             label: "Georgia" },
];

const EFFECTS = [
  { value: "appear",       label: "Line by line" },
  { value: "highlight",    label: "Viral highlight" },
  { value: "creator_bold", label: "Bold creator" },
  { value: "minimal",      label: "Minimal" },
  { value: "none",         label: "Classic subtitles" },
];

const PLACEMENT_PRESETS = [
  { label: "Top",    pos: { x: 50, y: 12 } },
  { label: "Center", pos: { x: 50, y: 50 } },
  { label: "Bottom", pos: { x: 50, y: 82 } },
];

function arrayBufferToBase64(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunk = 8192;
  for (let i = 0; i < bytes.byteLength; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function buildOutlineShadow(size, color = "#000000") {
  const s = size;
  return [
    `${-s}px ${-s}px 0 ${color}`, `0 ${-s}px 0 ${color}`, `${s}px ${-s}px 0 ${color}`,
    `${-s}px 0 0 ${color}`,                                 `${s}px 0 0 ${color}`,
    `${-s}px ${s}px 0 ${color}`,  `0 ${s}px 0 ${color}`,  `${s}px ${s}px 0 ${color}`,
  ].join(", ");
}

const LOCAL_API = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";

export function CaptionEditorPage() {
  const [searchParams] = useSearchParams();
  const videoUrl     = searchParams.get("url")          ?? "";
  const startTime    = parseFloat(searchParams.get("start")        ?? "0");
  const endTime      = parseFloat(searchParams.get("end")          ?? "30");
  const title        = searchParams.get("title")        ?? "Untitled clip";
  const videoId      = searchParams.get("videoId")      ?? "";
  const localVideoId = searchParams.get("localVideoId") ?? "";
  const isLocal      = !!localVideoId;
  const quality        = searchParams.get("quality")        ?? "360";
  const socialPreset   = searchParams.get("socialPreset")   ?? "original";
  const socialFit      = searchParams.get("socialFit")      ?? "crop";
  const combineQueueId = searchParams.get("combineQueueId") ?? "";
  const splitCellId    = searchParams.get("splitCellId")    ?? "";

  const [player,      setPlayer]      = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying,   setIsPlaying]   = useState(false);

  const [segments,   setSegments]   = useState([]);
  const [generating, setGenerating] = useState(false);
  const [exporting,  setExporting]  = useState(false);
  const [exportDone, setExportDone] = useState(false);
  const [error,      setError]      = useState("");

  // Position as percentage of phone screen (0–100)
  const [position,   setPosition]   = useState({ x: 50, y: 80 });
  const [isDragging, setIsDragging] = useState(false);
  const phoneScreenRef = useRef(null);
  const dragOriginRef  = useRef(null);

  const [customFont,    setCustomFont]    = useState(null); // { familyName, fontId, label }
  const [fontUploading, setFontUploading] = useState(false);
  const fontInputRef = useRef(null);

  const [style, setStyle] = useState({
    font:          "Impact",
    fontSize:      36,
    fontColor:     "#ffffff",
    accentColor:   "#ffcc00",
    outlineColor:  "#000000",
    effect:        "appear",
    bold:          true,
    italic:        false,
    outlineSize:   2,
    shadow:        false,
    box:           false,
    align:         "center",
    textCase:      "upper",
    letterSpacing: 0,
    lineHeight:    1.2,
    wordSpacing:   0,
  });

  // ── Player polling ──────────────────────────────────────────
  useEffect(() => {
    if (!player) return;
    const id = window.setInterval(() => {
      const t     = player.getCurrentTime?.() ?? 0;
      const state = player.getPlayerState?.();
      setCurrentTime(t);
      setIsPlaying(state === 1);
      if (state === 1 && t >= endTime) player.pauseVideo();
    }, 100);
    return () => window.clearInterval(id);
  }, [player, endTime]);

  const localVideoRef = useRef(null);

  const handleReady = useCallback((p) => {
    setPlayer(p);
    if (p) p.seekTo?.(startTime, true);
  }, [startTime]);

  const handleError = useCallback((e) => setError(String(e)), []);
  const noop        = useCallback(() => {}, []);

  const { containerId } = useYouTubePlayer(isLocal ? "" : videoId, {
    onReady:        isLocal ? noop : handleReady,
    onStatusChange: noop,
    onError:        isLocal ? noop : handleError,
  });

  // Wire up the local <video> element once it's in the DOM
  useEffect(() => {
    if (!isLocal || !localVideoRef.current) return;
    const video = localVideoRef.current;
    const adapter = {
      seekTo:          (t) => { video.currentTime = t; },
      getCurrentTime:  ()  => video.currentTime,
      playVideo:       ()  => video.play().catch(() => {}),
      pauseVideo:      ()  => video.pause(),
      getPlayerState:  ()  => (video.paused ? 2 : 1),
      setPlaybackRate: (r) => { video.playbackRate = r; },
    };
    function onCanPlay() { handleReady(adapter); }
    video.addEventListener("canplay", onCanPlay, { once: true });
    return () => video.removeEventListener("canplay", onCanPlay);
  }, [isLocal, handleReady]);

  const clipTime = Math.max(0, currentTime - startTime);

  const activeSegment = useMemo(() =>
    segments.find(s => clipTime >= s.start && clipTime <= s.end) ?? null,
    [clipTime, segments]
  );

  // ── Drag to reposition caption ──────────────────────────────
  function handleOverlayPointerDown(e) {
    e.preventDefault();
    e.stopPropagation();
    const rect = phoneScreenRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragOriginRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      pos: { ...position },
    };
    setIsDragging(true);
  }

  useEffect(() => {
    if (!isDragging) return;

    function onMove(e) {
      const rect = phoneScreenRef.current?.getBoundingClientRect();
      if (!rect || !dragOriginRef.current) return;
      const dx = ((e.clientX - dragOriginRef.current.clientX) / rect.width)  * 100;
      const dy = ((e.clientY - dragOriginRef.current.clientY) / rect.height) * 100;
      setPosition({
        x: Math.min(95, Math.max(5, dragOriginRef.current.pos.x + dx)),
        y: Math.min(95, Math.max(5, dragOriginRef.current.pos.y + dy)),
      });
    }

    function onUp() { setIsDragging(false); }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup",   onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup",   onUp);
    };
  }, [isDragging]);

  // ── Custom font upload ──────────────────────────────────────
  async function handleFontFile(file) {
    if (!file) return;
    setFontUploading(true);
    setError("");
    try {
      // Load client-side for live preview
      const arrayBuffer = await file.arrayBuffer();
      const familyName  = `CustomFont_${Date.now()}`;
      const face        = new FontFace(familyName, arrayBuffer);
      await face.load();
      document.fonts.add(face);

      // Upload to server for export burn-in
      const base64 = arrayBufferToBase64(arrayBuffer);
      const ext    = file.name.split(".").pop();
      const result = await uploadFont({ name: file.name, data: base64, ext });

      const label = file.name.replace(/\.[^.]+$/, "");
      setCustomFont({ familyName, fontId: result.fontId, label });
      setStyle(s => ({ ...s, font: familyName }));
    } catch (e) {
      setError(e.message);
    } finally {
      setFontUploading(false);
    }
  }

  // ── Playback helpers ────────────────────────────────────────
  function togglePlay() {
    if (!player) return;
    if (isPlaying) {
      player.pauseVideo();
    } else {
      if (currentTime >= endTime) player.seekTo(startTime, true);
      player.playVideo();
    }
  }

  function replay() {
    if (!player) return;
    player.seekTo(startTime, true);
    player.playVideo();
  }

  function seekToSegment(seg) {
    if (!player) return;
    player.seekTo(startTime + seg.start, true);
    player.pauseVideo();
  }

  // ── Caption generation ──────────────────────────────────────
  async function generate() {
    setError("");
    setGenerating(true);
    try {
      const payload = isLocal
        ? { videoId: localVideoId, startTime, endTime }
        : { url: videoUrl, startTime, endTime, quality };
      const r = await transcribeCaptions(payload);
      setSegments(r.segments ?? []);
    } catch (e) {
      setError(e.message);
    } finally {
      setGenerating(false);
    }
  }

  function editSegment(idx, text) {
    setSegments(prev => prev.map((s, i) => i === idx ? { ...s, text } : s));
  }

  function removeSegment(idx) {
    setSegments(prev => prev.filter((_, i) => i !== idx));
  }

  // ── Save captions for split screen ─────────────────────────
  function saveForSplit() {
    const config = {
      enabled:       segments.length > 0,
      segments,
      text:          segments.map(s => s.text).join("\n"),
      font:          style.font,
      fontColor:     style.fontColor,
      accentColor:   style.accentColor,
      borderColor:   style.outlineColor,
      effect:        style.effect,
      positionX:     position.x,
      positionY:     position.y,
      box:           style.box,
      textCase:      style.textCase,
      customFontId:  customFont?.fontId ?? null,
      letterSpacing: style.letterSpacing,
      lineHeight:    style.lineHeight,
    };
    localStorage.setItem(`split_cap_${splitCellId}`, JSON.stringify(config));
    window.close();
  }

  // ── Save captions for combine ───────────────────────────────
  function saveForCombine() {
    const config = {
      enabled:      segments.length > 0,
      segments,
      text:         segments.map(s => s.text).join("\n"),
      font:         style.font,
      fontColor:    style.fontColor,
      accentColor:  style.accentColor,
      borderColor:  style.outlineColor,
      effect:       style.effect,
      positionX:    position.x,
      positionY:    position.y,
      box:          style.box,
      textCase:     style.textCase,
      customFontId: customFont?.fontId ?? null,
      letterSpacing: style.letterSpacing,
      lineHeight:    style.lineHeight,
    };
    localStorage.setItem(`combine_cap_${combineQueueId}`, JSON.stringify(config));
    window.close();
  }

  // ── Export ──────────────────────────────────────────────────
  async function handleExport() {
    setError("");
    setExporting(true);
    try {
        const job = await startTrimJob({
        ...(isLocal ? { videoId: localVideoId } : { url: videoUrl }),
        startTime,
        endTime,
        format: "mp4",
        quality,
        socialFormat: { preset: socialPreset, fit: socialFit },
        captions: {
          enabled:     segments.length > 0,
          text:        segments.map(s => s.text).join("\n"),
          segments,
          font:        style.font,
          fontColor:   style.fontColor,
          accentColor: style.accentColor,
          borderColor: style.outlineColor,
          effect:      style.effect,
          positionX:    position.x,
          positionY:    position.y,
          box:          style.box,
          textCase:     style.textCase,
          customFontId:  customFont?.fontId ?? null,
          letterSpacing: style.letterSpacing,
          lineHeight:    style.lineHeight,
        },
      });

      let done = job;
      while (done.status !== "completed") {
        await new Promise(r => setTimeout(r, 1000));
        done = await fetchTrimJob(job.id);
        if (done.status === "failed") throw new Error(done.error || "Export failed.");
      }

      const blob = await downloadTrimJob(done.id);
      const safe = title.replace(/[^\w\s.-]/g, "").replace(/\s+/g, "-").slice(0, 60);
      const a    = document.createElement("a");
      a.href     = URL.createObjectURL(blob);
      a.download = `${safe}-captions.mp4`;
      a.click();
      URL.revokeObjectURL(a.href);

      setExportDone(true);
      setTimeout(() => setExportDone(false), 3000);
    } catch (e) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  }

  // ── Caption overlay ─────────────────────────────────────────
  // Always show text so style changes are always visible in preview
  const rawText   = activeSegment?.text || segments[0]?.text || "Sample caption";
  const isLive    = !!activeSegment;
  const previewText = style.textCase === "upper" ? rawText.toUpperCase()
                    : style.textCase === "lower" ? rawText.toLowerCase()
                    : rawText;

  const textShadow = style.outlineSize > 0
    ? buildOutlineShadow(style.outlineSize, style.outlineColor)
    : style.shadow
    ? "0 2px 12px rgba(0,0,0,0.95)"
    : "none";

  // ── Render ──────────────────────────────────────────────────
  return (
    <div className="editor-shell">

      {/* Header */}
      <header className="editor-header">
        <button className="editor-back" onClick={() => window.close()} type="button">
          <ArrowLeft size={16} /> Close
        </button>
        <div className="editor-title-block">
          <div className="eyebrow">Caption Editor</div>
          <h1 className="editor-video-title">{title}</h1>
        </div>
        {combineQueueId ? (
          <button
            className="primary-action editor-export-btn"
            onClick={saveForCombine}
            type="button"
          >
            <Check size={16} /> Save captions for combine
          </button>
        ) : splitCellId ? (
          <button
            className="primary-action editor-export-btn"
            onClick={saveForSplit}
            type="button"
          >
            <Check size={16} /> Save captions for split
          </button>
        ) : (
          <button
            className={`primary-action editor-export-btn${exportDone ? " is-done" : ""}`}
            onClick={handleExport}
            disabled={exporting}
            type="button"
          >
            {exporting  ? <><LoaderCircle className="spin" size={16} /> Exporting…</> :
             exportDone ? <><Check size={16} /> Saved!</>                             :
                          <><Download size={16} /> Export with captions</>}
          </button>
        )}
      </header>

      {error && <div className="error-banner editor-error">{error}</div>}

      {/* Body */}
      <div className="editor-body">

        {/* ── Phone preview column ── */}
        <div className="phone-col">
          <div className="phone-frame">
            <div className="phone-notch" />
            <div className="phone-screen" ref={phoneScreenRef}>
              {isLocal ? (
                <video
                  ref={localVideoRef}
                  src={`${LOCAL_API}/api/video/preview/${localVideoId}`}
                  className="phone-player"
                  preload="metadata"
                  playsInline
                />
              ) : (
                <div id={containerId} className="phone-player" />
              )}

              <div
                className={`caption-overlay effect-${style.effect}${isDragging ? " is-dragging" : ""}${!isLive ? " is-preview" : ""}`}
                style={{
                  left:             `${position.x}%`,
                  top:              `${position.y}%`,
                  transform:        "translate(-50%, -50%)",
                  fontFamily:       style.font,
                  fontSize:         style.fontSize,
                  color:            style.fontColor,
                  fontWeight:       style.bold   ? "900"    : "400",
                  fontStyle:        style.italic ? "italic" : "normal",
                  textAlign:        style.align,
                  textShadow,
                  background:       style.box && style.effect !== "highlight"
                                      ? "rgba(0,0,0,0.55)"
                                      : "transparent",
                  padding:          style.box ? "4px 10px" : "0 8px",
                  borderRadius:     style.box ? "4px" : "0",
                  letterSpacing:    `${style.letterSpacing}px`,
                  lineHeight:       style.lineHeight,
                  wordSpacing:      `${style.wordSpacing}px`,
                  cursor:           isDragging ? "grabbing" : "grab",
                  pointerEvents:    "all",
                  userSelect:       "none",
                }}
                onPointerDown={handleOverlayPointerDown}
              >
                {style.effect === "highlight" ? (
                  <mark
                    className="caption-mark"
                    style={{ background: style.accentColor, color: style.fontColor }}
                  >
                    {previewText}
                  </mark>
                ) : previewText}
              </div>
            </div>

            {/* Playback bar */}
            <div className="phone-controls">
              <button className="phone-ctrl" onClick={replay} title="Restart" type="button">
                <RotateCcw size={14} />
              </button>
              <button className="phone-play" onClick={togglePlay} type="button">
                {isPlaying ? <Pause size={18} /> : <Play size={18} />}
              </button>
              <span className="phone-time">
                {formatDuration(clipTime)} / {formatDuration(endTime - startTime)}
              </span>
            </div>
          </div>
        </div>

        {/* ── Editor panel ── */}
        <div className="editor-panel">

          {/* Captions */}
          <section className="editor-section">
            <div className="editor-section-head">
              <h2>Captions</h2>
              <button
                className="secondary-action"
                onClick={generate}
                disabled={generating || (!isLocal && !videoUrl)}
                type="button"
              >
                {generating
                  ? <><LoaderCircle className="spin" size={15} /> Generating…</>
                  : <><Mic size={15} /> Generate from speech</>}
              </button>
            </div>

            {segments.length === 0 && !generating && (
              <p className="editor-hint">
                Generate speech-synced captions, or click a segment to jump to it.
              </p>
            )}

            {segments.length > 0 && (
              <div className="segment-list">
                {segments.map((seg, idx) => (
                  <div
                    key={idx}
                    className={`segment-item${activeSegment === seg ? " is-active" : ""}`}
                    onClick={() => seekToSegment(seg)}
                  >
                    <span className="segment-ts">
                      {formatDuration(seg.start)} – {formatDuration(seg.end)}
                    </span>
                    <input
                      className="segment-input"
                      value={seg.text}
                      onChange={e => editSegment(idx, e.target.value)}
                      onClick={e => e.stopPropagation()}
                    />
                    <button
                      className="segment-del"
                      onClick={e => { e.stopPropagation(); removeSegment(idx); }}
                      type="button"
                      aria-label="Remove segment"
                    >×</button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Typography */}
          <section className="editor-section">
            <div className="editor-section-head"><h2>Typography</h2></div>

            <div className="font-preview-label" style={{ fontFamily: style.font }}>
              {style.font.replace(/['"]/g, "")}
            </div>

            <div className="style-grid">
              <label className="field">
                <span><Type size={13} /> Font</span>
                <select value={style.font} onChange={e => setStyle(s => ({ ...s, font: e.target.value }))}>
                  {customFont && (
                    <option value={customFont.familyName}>⭐ {customFont.label}</option>
                  )}
                  {FONTS.map(f => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
              </label>

              <div className="field font-upload-field">
                <span>Custom font</span>
                <button
                  type="button"
                  className="font-upload-btn"
                  onClick={() => fontInputRef.current?.click()}
                  disabled={fontUploading}
                >
                  {fontUploading
                    ? <><LoaderCircle className="spin" size={13} /> Uploading…</>
                    : <><Upload size={13} /> {customFont ? customFont.label : "Load .ttf / .otf"}</>}
                </button>
                <input
                  ref={fontInputRef}
                  type="file"
                  accept=".ttf,.otf,.woff,.woff2"
                  style={{ display: "none" }}
                  onChange={e => { handleFontFile(e.target.files[0]); e.target.value = ""; }}
                />
              </div>

              <label className="field">
                <span>Size — {style.fontSize}px</span>
                <input
                  type="range"
                  min={6}
                  max={80}
                  step={1}
                  value={style.fontSize}
                  onChange={e => setStyle(s => ({ ...s, fontSize: Number(e.target.value) }))}
                />
              </label>

              <label className="field">
                <span>Effect</span>
                <select value={style.effect} onChange={e => setStyle(s => ({ ...s, effect: e.target.value }))}>
                  {EFFECTS.map(ef => (
                    <option key={ef.value} value={ef.value}>{ef.label}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Align</span>
                <select value={style.align} onChange={e => setStyle(s => ({ ...s, align: e.target.value }))}>
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </label>

              <label className="field">
                <span>Case</span>
                <select value={style.textCase} onChange={e => setStyle(s => ({ ...s, textCase: e.target.value }))}>
                  <option value="upper">UPPERCASE</option>
                  <option value="normal">As typed</option>
                  <option value="lower">lowercase</option>
                </select>
              </label>

              <label className="field">
                <span>Letter spacing — {style.letterSpacing}px</span>
                <input
                  type="range"
                  min={-5}
                  max={30}
                  step={0.5}
                  value={style.letterSpacing}
                  onChange={e => setStyle(s => ({ ...s, letterSpacing: Number(e.target.value) }))}
                />
              </label>

              <label className="field">
                <span>Line height — {style.lineHeight}×</span>
                <input
                  type="range"
                  min={0.8}
                  max={3}
                  step={0.1}
                  value={style.lineHeight}
                  onChange={e => setStyle(s => ({ ...s, lineHeight: Number(e.target.value) }))}
                />
              </label>

              <label className="field">
                <span>Word spacing — {style.wordSpacing}px</span>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={1}
                  value={style.wordSpacing}
                  onChange={e => setStyle(s => ({ ...s, wordSpacing: Number(e.target.value) }))}
                />
              </label>
            </div>

            <div className="toggle-row">
              <button
                type="button"
                className={`style-toggle${style.bold ? " is-on" : ""}`}
                onClick={() => setStyle(s => ({ ...s, bold: !s.bold }))}
              >Bold</button>
              <button
                type="button"
                className={`style-toggle${style.italic ? " is-on" : ""}`}
                onClick={() => setStyle(s => ({ ...s, italic: !s.italic }))}
              >Italic</button>
              <button
                type="button"
                className={`style-toggle${style.outlineSize > 0 ? " is-on" : ""}`}
                onClick={() => setStyle(s => ({ ...s, outlineSize: s.outlineSize > 0 ? 0 : 2 }))}
              >Outline</button>
              <button
                type="button"
                className={`style-toggle${style.shadow ? " is-on" : ""}`}
                onClick={() => setStyle(s => ({ ...s, shadow: !s.shadow }))}
              >Shadow</button>
              <button
                type="button"
                className={`style-toggle${style.box ? " is-on" : ""}`}
                onClick={() => setStyle(s => ({ ...s, box: !s.box }))}
              >Background</button>
            </div>

            {style.outlineSize > 0 && (
              <div className="outline-controls">
                <label className="field outline-size-field">
                  <span>Outline size — {style.outlineSize}px</span>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    step={1}
                    value={style.outlineSize}
                    onChange={e => setStyle(s => ({ ...s, outlineSize: Number(e.target.value) }))}
                  />
                </label>
                <label className="color-pick outline-color-pick">
                  <input
                    type="color"
                    value={style.outlineColor}
                    onChange={e => setStyle(s => ({ ...s, outlineColor: e.target.value }))}
                  />
                  <div className="color-swatch" style={{ background: style.outlineColor }} />
                  <span>Outline color</span>
                </label>
              </div>
            )}
          </section>

          {/* Position */}
          <section className="editor-section">
            <div className="editor-section-head">
              <h2>Position</h2>
              <span className="editor-hint-inline"><Move size={12} /> drag on preview</span>
            </div>
            <div className="placement-presets">
              {PLACEMENT_PRESETS.map(({ label, pos }) => (
                <button
                  key={label}
                  type="button"
                  className="placement-btn"
                  onClick={() => setPosition(pos)}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          {/* Colors */}
          <section className="editor-section">
            <div className="editor-section-head"><h2>Colors</h2></div>
            <div className="color-row">
              <label className="color-pick">
                <input
                  type="color"
                  value={style.fontColor}
                  onChange={e => setStyle(s => ({ ...s, fontColor: e.target.value }))}
                />
                <div className="color-swatch" style={{ background: style.fontColor }} />
                <span>Text</span>
              </label>
              <label className="color-pick">
                <input
                  type="color"
                  value={style.accentColor}
                  onChange={e => setStyle(s => ({ ...s, accentColor: e.target.value }))}
                />
                <div className="color-swatch" style={{ background: style.accentColor }} />
                <span>Accent</span>
              </label>
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}
