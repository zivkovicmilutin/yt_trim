import { useEffect, useMemo, useState } from "react";
import { Grid2x2, Layers, Plus, Scissors, Type } from "lucide-react";
import { ExportProgress } from "./components/ExportProgress.jsx";
import { ExportSettingsBar } from "./components/ExportSettingsBar.jsx";
import { LocalVideoPlayer } from "./components/LocalVideoPlayer.jsx";
import { TimelineControls } from "./components/TimelineControls.jsx";
import { TrimControlPanel } from "./components/TrimControlPanel.jsx";
import { VideoLoader } from "./components/VideoLoader.jsx";
import { YouTubePlayer } from "./components/YouTubePlayer.jsx";
import { useTrimSelection } from "./hooks/useTrimSelection.js";
import {
  downloadTrimJob,
  fetchMetadata,
  fetchTrimJob,
  startTrimJob
} from "./services/api.js";
import { formatDuration } from "./utils/time.js";
import { validateTrimSelection } from "./utils/validation.js";

export function App() {
  const [url,           setUrl]           = useState("");
  const [localVideoId,  setLocalVideoId]  = useState(null); // filename for uploaded video
  const [videoSource,   setVideoSource]   = useState(null); // "youtube" | "local"
  const [metadata, setMetadata] = useState(null);
  const [player, setPlayer] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [quality, setQuality] = useState("360");
  const [socialFormat, setSocialFormat] = useState({ preset: "original", fit: "crop" });
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportJob, setExportJob] = useState(null);
  const [error, setError] = useState("");
  const [history,      setHistory]      = useState(() => readHistory());
  const [combineQueue, setCombineQueue] = useState(() => readCombineQueue());
  const [playerDebug, setPlayerDebug] = useState({
    api: "idle",
    player: "idle",
    state: "no video"
  });

  const trim = useTrimSelection(metadata?.duration || 0);
  const validation = useMemo(
    () => validateTrimSelection(trim.startTime, trim.endTime, metadata?.duration || 0),
    [trim.startTime, trim.endTime, metadata?.duration]
  );

  useEffect(() => {
    if (!player) return undefined;
    const timer = window.setInterval(() => {
      const nextTime = player.getCurrentTime?.() || 0;
      setCurrentTime(nextTime);
    }, 250);
    return () => window.clearInterval(timer);
  }, [player]);

  useEffect(() => {
    if (!player) return;
    player.setPlaybackRate?.(speed);
  }, [player, speed]);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key.toLowerCase() === "s") trim.setStart(currentTime);
      if (event.key.toLowerCase() === "e") trim.setEnd(currentTime);
      if (event.code === "Space" && player) {
        event.preventDefault();
        const state = player.getPlayerState?.();
        if (state === 1) player.pauseVideo();
        else player.playVideo();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentTime, player, trim]);

  async function handleLoadVideo(nextUrl) {
    setError("");
    setPlayerDebug({ api: "idle", player: "idle", state: "loading metadata" });
    setLoading(true);
    setMetadata(null);
    setVideoSource(null);

    try {
      const nextMetadata = await fetchMetadata(nextUrl);
      setUrl(nextUrl);
      setLocalVideoId(null);
      setVideoSource("youtube");
      setMetadata(nextMetadata);
      trim.reset(0, Math.min(30, nextMetadata.duration));
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }

  function handleLocalVideoLoad({ videoId, title, duration }) {
    setError("");
    setMetadata({ title, duration, thumbnail: null, videoId: null });
    setLocalVideoId(videoId);
    setVideoSource("local");
    setUrl("");
    trim.reset(0, Math.min(30, duration));
  }

  function previewSelection() {
    if (!player || !validation.valid) return;
    player.seekTo(trim.startTime, true);
    player.playVideo();

    const previewTimer = window.setInterval(() => {
      const time = player.getCurrentTime?.() || 0;
      if (time >= trim.endTime) {
        player.pauseVideo();
        window.clearInterval(previewTimer);
      }
    }, 100);
  }

  function addToCombineQueue() {
    if (!metadata || !validation.valid) return;
    const item = {
      queueId:         `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      source:          videoSource,
      videoId:         videoSource === "local" ? localVideoId : null,
      youtubeVideoId:  videoSource === "youtube" ? metadata.videoId : null,
      url:             videoSource === "youtube" ? url : null,
      title:           metadata.title,
      startTime:       trim.startTime,
      endTime:         trim.endTime,
      quality,
      thumbnail:       metadata.thumbnail ?? null,
      captions:        null,
    };
    const next = [...combineQueue, item];
    setCombineQueue(next);
    localStorage.setItem("combineQueue", JSON.stringify(next));
  }

  function openCombineEditor() {
    window.open("/combine-editor", "_blank", "width=1400,height=900,noopener");
  }

  function clearCombineQueue() {
    setCombineQueue([]);
    localStorage.removeItem("combineQueue");
  }

  function openSplitEditor() {
    window.open("/split-editor", "_blank", "width=1400,height=900,noopener");
  }

  function openCaptionEditor() {
    const params = new URLSearchParams({
      start:        trim.startTime,
      end:          trim.endTime,
      title:        metadata.title,
      quality,
      socialPreset: socialFormat.preset,
      socialFit:    socialFormat.fit,
    });
    if (videoSource === "local") {
      params.set("localVideoId", localVideoId);
    } else {
      params.set("url",     url);
      params.set("videoId", metadata.videoId);
    }
    window.open(`/caption-editor?${params}`, "_blank", "width=1300,height=860,noopener");
  }

  async function exportSelection() {
    setError("");
    setExportJob(null);
    if (!validation.valid) {
      setError(validation.message);
      return;
    }

    setExporting(true);
    try {
      const job = await startTrimJob({
        ...(videoSource === "local" ? { videoId: localVideoId } : { url }),
        startTime: trim.startTime,
        endTime:   trim.endTime,
        format:    "mp4",
        quality,
        socialFormat,
        captions:  { enabled: false },
      });
      setExportJob(job);

      const completedJob = await waitForTrimJob(job.id, setExportJob);
      const blob = await downloadTrimJob(completedJob.id);

      const filename = `${safeFileName(metadata.title)}-${formatDuration(trim.duration)}.mp4`;
      downloadBlob(blob, filename);

      const nextHistory = [
        {
          id:        `${metadata.videoId}-${Date.now()}`,
          title:     metadata.title,
          url,
          startTime: trim.startTime,
          endTime:   trim.endTime,
          createdAt: new Date().toISOString()
        },
        ...history
      ].slice(0, 6);
      setHistory(nextHistory);
      localStorage.setItem("trimHistory", JSON.stringify(nextHistory));
    } catch (exportError) {
      setError(exportError.message);
    } finally {
      setExporting(false);
      window.setTimeout(() => setExportJob(null), 2500);
    }
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <div className="eyebrow">Local clip exporter</div>
          <h1><Scissors size={30} /> YouTube Trimmer</h1>
        </div>
        <div className="status-pill">Requires yt-dlp + FFmpeg</div>
      </header>

      <VideoLoader
        onYouTubeSubmit={handleLoadVideo}
        onLocalLoad={handleLocalVideoLoad}
        loading={loading}
      />

      {error ? <div className="error-banner">{error}</div> : null}

      <section className="workspace">
        <div className="player-column">
          {videoSource === "local" ? (
            <LocalVideoPlayer
              videoId={localVideoId}
              onReady={setPlayer}
              onError={setError}
            />
          ) : (
            <YouTubePlayer
              videoId={metadata?.videoId}
              onReady={setPlayer}
              onStatusChange={setPlayerDebug}
              onError={setError}
              debug={playerDebug}
            />
          )}
          {metadata ? (
            <TimelineControls
              duration={metadata.duration}
              currentTime={currentTime}
              startTime={trim.startTime}
              endTime={trim.endTime}
              onSeek={(time) => player?.seekTo(time, true)}
              onStartChange={trim.setStart}
              onEndChange={trim.setEnd}
            />
          ) : (
            <div className="empty-state">Load a YouTube URL to start trimming.</div>
          )}
          <div className="below-player-options">
            <ExportSettingsBar
              disabled={!metadata || exporting}
              speed={speed}
              onSpeedChange={setSpeed}
              quality={quality}
              onQualityChange={setQuality}
              socialFormat={socialFormat}
              onSocialFormatChange={setSocialFormat}
            />
            {metadata && validation.valid ? (
              <div className="clip-action-row">
                <button className="caption-editor-launcher" onClick={openCaptionEditor} type="button">
                  <Type size={17} /> Caption Editor
                </button>
                <button className="add-to-queue-btn" onClick={addToCombineQueue} type="button">
                  <Plus size={15} /> Add to Queue
                </button>
              </div>
            ) : null}
            <button className="split-editor-launcher" onClick={openSplitEditor} type="button">
              <Grid2x2 size={15}/> Split Screen
            </button>
            {combineQueue.length > 0 && (
              <div className="combine-queue-bar">
                <span className="combine-queue-count">
                  <Layers size={14} /> {combineQueue.length} clip{combineQueue.length !== 1 ? "s" : ""} queued
                </span>
                <button className="combine-open-btn" onClick={openCombineEditor} type="button">
                  Open Combine Editor
                </button>
                <button className="combine-clear-btn" onClick={clearCombineQueue} type="button" title="Clear queue">
                  ×
                </button>
              </div>
            )}
          </div>
        </div>

        <TrimControlPanel
          metadata={metadata}
          currentTime={currentTime}
          selection={trim}
          validation={validation}
          onSetStart={() => trim.setStart(currentTime)}
          onSetEnd={() => trim.setEnd(currentTime)}
          onPreview={previewSelection}
          onExport={exportSelection}
          exporting={exporting}
        />
      </section>

      <ExportProgress job={exportJob} />

      {history.length ? (
        <section className="history">
          <h2>Recent trims</h2>
          <div className="history-list">
            {history.map((item) => (
              <button key={item.id} onClick={() => handleLoadVideo(item.url)} className="history-item">
                <span>{item.title}</span>
                <strong>{formatDuration(item.startTime)} - {formatDuration(item.endTime)}</strong>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}

function readHistory() {
  try { return JSON.parse(localStorage.getItem("trimHistory") || "[]"); } catch { return []; }
}

function readCombineQueue() {
  try { return JSON.parse(localStorage.getItem("combineQueue") || "[]"); } catch { return []; }
}

function downloadBlob(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

function safeFileName(value) {
  return String(value || "youtube-clip")
    .replace(/[^\w\s.-]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 80);
}

async function waitForTrimJob(jobId, onUpdate) {
  for (;;) {
    await delay(1000);
    const job = await fetchTrimJob(jobId);
    onUpdate(job);
    if (job.status === "completed") return job;
    if (job.status === "failed") throw new Error(job.error || job.message || "Export failed.");
  }
}

function delay(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
