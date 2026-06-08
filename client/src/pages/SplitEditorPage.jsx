import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Check, Download, Eye, Film, Grid2x2,
  LoaderCircle, Pause, Play, Plus, RotateCcw,
  Type, Volume2, VolumeX, Youtube,
} from "lucide-react";
import { startSplitJob, fetchSplitJob, downloadSplitJob } from "../services/api.js";
import { formatDuration } from "../utils/time.js";

const LOCAL_API = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";

const QUEUE_KEY = "combineQueue";
function readQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch { return []; }
}

// ── Layout presets ─────────────────────────────────────────────
const PRESETS = [
  { id:"row-2",  label:"2 cols",  type:"row",    colSizes:[50,50],            rowSizes:[100] },
  { id:"row-3",  label:"3 cols",  type:"row",    colSizes:[33.3,33.4,33.3],   rowSizes:[100] },
  { id:"row-4",  label:"4 cols",  type:"row",    colSizes:[25,25,25,25],      rowSizes:[100] },
  { id:"row-5",  label:"5 cols",  type:"row",    colSizes:[20,20,20,20,20],   rowSizes:[100] },
  { id:"col-2",  label:"2 rows",  type:"col",    colSizes:[100],              rowSizes:[50,50] },
  { id:"col-3",  label:"3 rows",  type:"col",    colSizes:[100],              rowSizes:[33.3,33.4,33.3] },
  { id:"grid-4", label:"2×2",     type:"grid",   colSizes:[50,50],            rowSizes:[50,50] },
  { id:"feat-l", label:"Big L",   type:"feat-l", colSizes:[60,40],            rowSizes:[50,50] },
  { id:"feat-r", label:"Big R",   type:"feat-r", colSizes:[40,60],            rowSizes:[50,50] },
  { id:"feat-t", label:"Big T",   type:"feat-t", colSizes:[50,50],            rowSizes:[60,40] },
  { id:"feat-b", label:"Big B",   type:"feat-b", colSizes:[50,50],            rowSizes:[40,60] },
];

function getCellCount(type, nc, nr) {
  if (type === "row") return nc;
  if (type === "col") return nr;
  if (type === "grid") return nc * nr;
  return 3;
}

function computeCellGeometry(layoutType, colSizes, rowSizes) {
  const cT = colSizes.reduce((a,b)=>a+b,0);
  const rT = rowSizes.reduce((a,b)=>a+b,0);
  const cP = colSizes.map(s=>(s/cT)*100);
  const rP = rowSizes.map(s=>(s/rT)*100);

  if (layoutType === "row") {
    let x=0; return cP.map(w=>{const g={x,y:0,w,h:100};x+=w;return g;});
  }
  if (layoutType === "col") {
    let y=0; return rP.map(h=>{const g={x:0,y,w:100,h};y+=h;return g;});
  }
  if (layoutType === "grid") {
    const cells=[]; let y=0;
    for (const rh of rP){let x=0; for(const cw of cP){cells.push({x,y,w:cw,h:rh});x+=cw;} y+=rh;}
    return cells;
  }
  if (layoutType === "feat-l") {
    const bw=cP[0]; return [{x:0,y:0,w:bw,h:100},{x:bw,y:0,w:100-bw,h:50},{x:bw,y:50,w:100-bw,h:50}];
  }
  if (layoutType === "feat-r") {
    const sw=cP[0]; return [{x:0,y:0,w:sw,h:50},{x:0,y:50,w:sw,h:50},{x:sw,y:0,w:100-sw,h:100}];
  }
  if (layoutType === "feat-t") {
    const bh=rP[0]; return [{x:0,y:0,w:100,h:bh},{x:0,y:bh,w:50,h:100-bh},{x:50,y:bh,w:50,h:100-bh}];
  }
  if (layoutType === "feat-b") {
    const sh=rP[0]; return [{x:0,y:0,w:50,h:sh},{x:50,y:0,w:50,h:sh},{x:0,y:sh,w:100,h:100-sh}];
  }
  return [{x:0,y:0,w:100,h:100}];
}

function computeDividers(layoutType, colSizes, rowSizes) {
  const cT=colSizes.reduce((a,b)=>a+b,0), rT=rowSizes.reduce((a,b)=>a+b,0);
  const divs=[];
  const addV=(sz,t)=>{let x=0;for(let i=0;i<sz.length-1;i++){x+=(sz[i]/t)*100;divs.push({orientation:"v",pos:x,idx:i});}};
  const addH=(sz,t)=>{let y=0;for(let i=0;i<sz.length-1;i++){y+=(sz[i]/t)*100;divs.push({orientation:"h",pos:y,idx:i});}};
  if (layoutType==="row") addV(colSizes,cT);
  else if (layoutType==="col") addH(rowSizes,rT);
  else if (layoutType==="grid") {addV(colSizes,cT);addH(rowSizes,rT);}
  else if (layoutType==="feat-l"||layoutType==="feat-r") addV(colSizes,cT);
  else if (layoutType==="feat-t"||layoutType==="feat-b") addH(rowSizes,rT);
  return divs;
}

// ── SVG preset icon ────────────────────────────────────────────
function PresetIcon({ preset }) {
  const {type,colSizes,rowSizes}=preset;
  const W=32,H=20,g=1.5;
  const cT=colSizes.reduce((a,b)=>a+b,0), rT=rowSizes.reduce((a,b)=>a+b,0);
  const cP=colSizes.map(s=>s/cT), rP=rowSizes.map(s=>s/rT);
  const rects=[];
  if (type==="row") { let x=0; for(const cp of cP){rects.push({x:x+g/2,y:g/2,w:cp*W-g,h:H-g});x+=cp*W;} }
  else if (type==="col") { let y=0; for(const rp of rP){rects.push({x:g/2,y:y+g/2,w:W-g,h:rp*H-g});y+=rp*H;} }
  else if (type==="grid") { let y=0; for(const rp of rP){let x=0;for(const cp of cP){rects.push({x:x+g/2,y:y+g/2,w:cp*W-g,h:rp*H-g});x+=cp*W;}y+=rp*H;} }
  else if (type==="feat-l") { const bw=cP[0]*W; rects.push({x:g/2,y:g/2,w:bw-g,h:H-g},{x:bw+g/2,y:g/2,w:W-bw-g,h:H/2-g},{x:bw+g/2,y:H/2+g/2,w:W-bw-g,h:H/2-g}); }
  else if (type==="feat-r") { const sw=cP[0]*W; rects.push({x:g/2,y:g/2,w:sw-g,h:H/2-g},{x:g/2,y:H/2+g/2,w:sw-g,h:H/2-g},{x:sw+g/2,y:g/2,w:W-sw-g,h:H-g}); }
  else if (type==="feat-t") { const bh=rP[0]*H; rects.push({x:g/2,y:g/2,w:W-g,h:bh-g},{x:g/2,y:bh+g/2,w:W/2-g,h:H-bh-g},{x:W/2+g/2,y:bh+g/2,w:W/2-g,h:H-bh-g}); }
  else if (type==="feat-b") { const sh=rP[0]*H; rects.push({x:g/2,y:g/2,w:W/2-g,h:sh-g},{x:W/2+g/2,y:g/2,w:W/2-g,h:sh-g},{x:g/2,y:sh+g/2,w:W-g,h:H-sh-g}); }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="spe-icon" aria-hidden="true">
      {rects.map((r,i)=><rect key={i} x={r.x} y={r.y} width={Math.max(0,r.w)} height={Math.max(0,r.h)} rx="1.5" fill="currentColor"/>)}
    </svg>
  );
}

// ── YouTube API loader (shared across invocations) ─────────────
let _ytApiPromise;
function loadYTApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (_ytApiPromise) return _ytApiPromise;
  _ytApiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    const timer = setTimeout(() => reject(new Error("YT API timeout")), 15000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      prev?.();
      resolve(window.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => { clearTimeout(timer); reject(new Error("YT API load failed")); };
    document.body.appendChild(s);
  });
  return _ytApiPromise;
}

// ── Split preview modal ────────────────────────────────────────
function SplitPreviewModal({ cells, cellGeoms, outW, outH, syncMode, onClose }) {
  const videoRefs = useRef([]);   // <video> elements indexed by cell idx
  const ytRefs    = useRef([]);   // YT.Player instances indexed by cell idx
  const timers    = useRef([]);   // pending setTimeout IDs to clear on pause
  const [playing, setPlaying] = useState(false);
  const [seqIdx,  setSeqIdx]  = useState(-1);

  const fitMap = { contain:"contain", cover:"cover", stretch:"fill" };

  // Initialise YouTube players after the divs are in the DOM
  useEffect(() => {
    const ytCells = cells.filter(c => c.clip?.source === "youtube" && c.clip?.youtubeVideoId);
    if (!ytCells.length) return;
    let cancelled = false;

    loadYTApi().then(YT => {
      if (cancelled) return;
      cells.forEach((cell, idx) => {
        if (cell.clip?.source !== "youtube" || !cell.clip?.youtubeVideoId) return;
        const el = document.getElementById(`sp-yt-${cell.id}`);
        if (!el) return;
        const p = new YT.Player(el, {
          videoId: cell.clip.youtubeVideoId,
          playerVars: { controls:0, enablejsapi:1, modestbranding:1,
                        origin:window.location.origin, playsinline:1, rel:0,
                        start: Math.floor(cell.clip.startTime || 0) },
          events: {
            onReady: e => {
              e.target.seekTo(cell.clip.startTime || 0, true);
              e.target.pauseVideo();
            }
          }
        });
        ytRefs.current[idx] = p;
      });
    }).catch(() => {});

    return () => {
      cancelled = true;
      ytRefs.current.forEach(p => { try { p?.destroy(); } catch {} });
      ytRefs.current = [];
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function clearTimers() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }

  function pauseAll() {
    clearTimers();
    setPlaying(false);
    setSeqIdx(-1);
    videoRefs.current.forEach(v => { if (v) { v.pause(); v.onended = null; } });
    ytRefs.current.forEach(p => { try { p?.pauseVideo(); } catch {} });
  }

  // Play one cell, call onDone when it finishes (for sequential mode)
  function playCell(idx, onDone) {
    const cell = cells[idx];
    const clip = cell?.clip;
    if (!clip) { onDone(); return; }
    const dur = Math.max(0.3, (clip.endTime ?? 30) - (clip.startTime ?? 0));

    if (clip.source === "local") {
      const v = videoRefs.current[idx];
      if (!v) { timers.current.push(setTimeout(onDone, dur * 1000)); return; }
      v.currentTime = 0;
      v.play().catch(() => {});
      v.onended = null;
      timers.current.push(setTimeout(() => { v.pause(); onDone(); }, dur * 1000));
    } else {
      const p = ytRefs.current[idx];
      if (!p) { timers.current.push(setTimeout(onDone, dur * 1000)); return; }
      try {
        p.seekTo(clip.startTime || 0, true);
        p.playVideo();
        timers.current.push(setTimeout(() => { try { p.pauseVideo(); } catch {} onDone(); }, dur * 1000));
      } catch { timers.current.push(setTimeout(onDone, dur * 1000)); }
    }
  }

  function startSequential(idx) {
    if (idx >= cells.length) { setPlaying(false); setSeqIdx(-1); return; }
    setSeqIdx(idx);
    playCell(idx, () => startSequential(idx + 1));
  }

  function startSimultaneous() {
    clearTimers();
    cells.forEach((cell, idx) => {
      const clip = cell?.clip;
      if (!clip) return;
      const dur = Math.max(0.3, (clip.endTime ?? 30) - (clip.startTime ?? 0));
      if (clip.source === "local") {
        const v = videoRefs.current[idx];
        if (!v) return;
        v.currentTime = 0;
        v.play().catch(() => {});
        timers.current.push(setTimeout(() => v.pause(), dur * 1000));
      } else {
        const p = ytRefs.current[idx];
        if (!p) return;
        try {
          p.seekTo(clip.startTime || 0, true);
          p.playVideo();
          timers.current.push(setTimeout(() => { try { p.pauseVideo(); } catch {} }, dur * 1000));
        } catch {}
      }
    });
  }

  function handlePlay() {
    clearTimers();
    setPlaying(true);
    if (syncMode === "staggered") startSequential(0);
    else startSimultaneous();
  }

  function handleRestart() {
    pauseAll();
    // Rewind everything before re-playing
    videoRefs.current.forEach((v, i) => { if (v) v.currentTime = 0; });
    ytRefs.current.forEach((p, i) => {
      if (!p) return;
      try { p.seekTo(cells[i]?.clip?.startTime || 0, true); p.pauseVideo(); } catch {}
    });
    setTimeout(handlePlay, 250);
  }

  function handleClose() { pauseAll(); onClose(); }

  return (
    <div className="sp-overlay" onClick={e => { if (e.target === e.currentTarget) handleClose(); }}>
      <div className="sp-modal">
        <div className="sp-modal-hd">
          <span>Preview — {outW}×{outH}</span>
          <button className="sp-modal-close" onClick={handleClose} type="button">×</button>
        </div>
        <div className="sp-canvas-wrap">
          <div className="sp-canvas" style={{ aspectRatio:`${outW} / ${outH}` }}>
            {cellGeoms.map((g, idx) => {
              const cell = cells[idx];
              const clip = cell?.clip;
              const active = syncMode === "staggered" ? seqIdx === idx : playing;
              const fit = fitMap[cell?.fitMode] || "contain";
              return (
                <div
                  key={idx}
                  className={`sp-cell${active ? " sp-cell-active" : ""}`}
                  style={{ left:`${g.x}%`, top:`${g.y}%`, width:`${g.w}%`, height:`${g.h}%` }}
                >
                  {clip?.source === "local" ? (
                    <video
                      ref={el => { videoRefs.current[idx] = el; }}
                      src={`${LOCAL_API}/api/video/preview/${clip.videoId}`}
                      style={{ width:"100%", height:"100%", objectFit:fit, display:"block" }}
                      preload="metadata"
                      playsInline
                      muted={!!cell?.muted}
                    />
                  ) : clip?.source === "youtube" ? (
                    <div className="sp-yt-wrap">
                      <div id={`sp-yt-${cell.id}`} />
                    </div>
                  ) : (
                    <div className="sp-cell-empty" />
                  )}
                  <span className="sp-cell-num">{idx + 1}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="sp-modal-ctrls">
          <button className="sp-ctrl-btn" onClick={handleRestart} type="button" title="Restart">
            <RotateCcw size={13}/>
          </button>
          <button className="sp-play-btn" onClick={playing ? pauseAll : handlePlay} type="button">
            {playing ? <><Pause size={14}/> Pause</> : <><Play size={14}/> Play</>}
          </button>
          {syncMode === "staggered" && (
            <span className="sp-modal-hint">Sequential — clips play one after another</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Cell with clip assigned ────────────────────────────────────
function CellContent({ cell, onRemove }) {
  const {clip,muted,volume,fitMode,captions}=cell;
  const fitCss = { contain:"contain", cover:"cover", stretch:"fill" }[fitMode||"contain"];
  return (
    <div className="scell-inner">
      {clip.thumbnail
        ? <img src={clip.thumbnail} alt="" className="scell-thumb" style={{objectFit:fitCss}}/>
        : <div className="scell-nothumb">{clip.source==="youtube"?<Youtube size={26} opacity={0.4}/>:<Film size={26} opacity={0.4}/>}</div>
      }
      <div className="scell-overlay">
        <div className="scell-title">{clip.title}</div>
        <div className="scell-dur">{formatDuration(clip.startTime)} – {formatDuration(clip.endTime)}</div>
      </div>
      <div className="scell-badges">
        {muted && <span className="scell-badge">🔇</span>}
        {!muted && volume!==1.0 && <span className="scell-badge">{Math.round(volume*100)}%</span>}
        {captions?.enabled && <span className="scell-badge scell-badge-cc">CC</span>}
        {fitMode && fitMode!=="contain" && <span className="scell-badge scell-badge-fit">{fitMode}</span>}
      </div>
      <button className="scell-rm" onClick={e=>{e.stopPropagation();onRemove();}} type="button">×</button>
    </div>
  );
}

// ── Empty cell ─────────────────────────────────────────────────
function CellEmpty({ availableClips, onAssign }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <div className="scell-inner scell-add" onClick={e=>{e.stopPropagation();setOpen(true);}}>
        <Plus size={20} opacity={0.5}/><span>Assign clip</span>
      </div>
    );
  }
  return (
    <div className="scell-inner scell-picker" onClick={e=>e.stopPropagation()}>
      <div className="scell-picker-hd">Select clip</div>
      {availableClips.length===0
        ? <div className="scell-picker-empty">Queue is empty — add clips from the main window first.</div>
        : <div className="scell-picker-list">
            {availableClips.map(c=>(
              <button key={c.queueId} className="scell-opt" type="button"
                onClick={()=>{onAssign(c);setOpen(false);}}>
                {c.thumbnail&&<img src={c.thumbnail} alt=""/>}
                <div>
                  <div className="scell-opt-title">{c.title}</div>
                  <div className="scell-opt-dur">{formatDuration(c.startTime)} – {formatDuration(c.endTime)}</div>
                </div>
              </button>
            ))}
          </div>
      }
      <button className="scell-picker-cancel" type="button" onClick={()=>setOpen(false)}>Cancel</button>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────
export function SplitEditorPage() {
  const [layoutType, setLayoutType] = useState("row");
  const [colSizes,   setColSizes]   = useState([50, 50]);
  const [rowSizes,   setRowSizes]   = useState([100]);
  const [cells,      setCells]      = useState([
    { id:"c0", clip:null, volume:1.0, muted:false, fitMode:"contain", captions:null },
    { id:"c1", clip:null, volume:1.0, muted:false, fitMode:"contain", captions:null },
  ]);
  const [selIdx,     setSelIdx]     = useState(0);
  const [syncMode,   setSyncMode]   = useState("simultaneous");
  const [outputRes,  setOutputRes]  = useState("1920x1080");
  const [availClips, setAvailClips] = useState(readQueue);
  const [job,         setJob]        = useState(null);
  const [exporting,   setExporting]  = useState(false);
  const [done,        setDone]       = useState(false);
  const [error,       setError]      = useState("");
  const [showPreview, setShowPreview]= useState(false);

  const canvasRef = useRef(null);

  useEffect(() => {
    const onFocus = () => setAvailClips(readQueue());
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  // Pick up caption configs saved by the caption editor window
  useEffect(() => {
    function onStorage(e) {
      if (!e.key?.startsWith("split_cap_")) return;
      const cellId = e.key.replace("split_cap_", "");
      try {
        const config = JSON.parse(e.newValue || "null");
        setCells(prev => prev.map(c => c.id === cellId ? { ...c, captions: config } : c));
        localStorage.removeItem(e.key);
      } catch { /* ignore */ }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function openCaptionEditorForCell(idx) {
    const cell = cells[idx];
    if (!cell?.clip) return;
    const clip = cell.clip;
    const params = new URLSearchParams({
      start:        clip.startTime,
      end:          clip.endTime,
      title:        clip.title,
      quality:      clip.quality || "720",
      splitCellId:  cell.id,
      socialPreset: "original",
      socialFit:    "crop",
    });
    if (clip.source === "local") {
      params.set("localVideoId", clip.videoId);
    } else {
      params.set("url",     clip.url || "");
      params.set("videoId", clip.youtubeVideoId || "");
    }
    window.open(`/caption-editor?${params}`, "_blank", "width=1300,height=860,noopener");
  }

  function applyPreset(preset) {
    const newCount = getCellCount(preset.type, preset.colSizes.length, preset.rowSizes.length);
    setLayoutType(preset.type);
    setColSizes([...preset.colSizes]);
    setRowSizes([...preset.rowSizes]);
    setCells(prev => {
      const base = prev.slice(0, newCount);
      while (base.length < newCount) base.push({ id:`c${base.length}-${Date.now()}`, clip:null, volume:1.0, muted:false, fitMode:"contain", captions:null });
      return base;
    });
    setSelIdx(0);
  }

  const startDrag = useCallback((e, orientation, idx) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x0=e.clientX, y0=e.clientY;
    const snapCol=colSizes.slice(), snapRow=rowSizes.slice();

    function move(me) {
      if (orientation==="v") {
        const d=((me.clientX-x0)/rect.width)*100;
        const total=snapCol.reduce((a,b)=>a+b,0);
        const ns=snapCol.map(s=>s);
        ns[idx]=Math.max(total*0.05, ns[idx]+d);
        ns[idx+1]=Math.max(total*0.05, ns[idx+1]-d);
        const nt=ns.reduce((a,b)=>a+b,0);
        setColSizes(ns.map(s=>(s/nt)*100));
      } else {
        const d=((me.clientY-y0)/rect.height)*100;
        const total=snapRow.reduce((a,b)=>a+b,0);
        const ns=snapRow.map(s=>s);
        ns[idx]=Math.max(total*0.05, ns[idx]+d);
        ns[idx+1]=Math.max(total*0.05, ns[idx+1]-d);
        const nt=ns.reduce((a,b)=>a+b,0);
        setRowSizes(ns.map(s=>(s/nt)*100));
      }
    }
    function up() { document.removeEventListener("mousemove",move); document.removeEventListener("mouseup",up); }
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  }, [colSizes, rowSizes]);

  function updateCell(idx, updates) {
    setCells(prev => prev.map((c,i) => i===idx ? {...c,...updates} : c));
  }

  const cellGeoms  = computeCellGeometry(layoutType, colSizes, rowSizes);
  const dividers   = computeDividers(layoutType, colSizes, rowSizes);
  const [outW, outH] = outputRes.split("x").map(Number);
  const allAssigned  = cells.every(c => c.clip);
  const sel          = cells[selIdx];

  async function handleExport() {
    if (!allAssigned) { setError("Assign a clip to every cell before rendering."); return; }
    setError(""); setDone(false); setExporting(true);
    try {
      const j = await startSplitJob({
        cells: cells.map(c => ({
          clip: { source:c.clip.source, videoId:c.clip.videoId||null, youtubeVideoId:c.clip.youtubeVideoId||null,
                  url:c.clip.url||null, title:c.clip.title, startTime:c.clip.startTime, endTime:c.clip.endTime, quality:c.clip.quality||"720" },
          volume:c.volume, muted:c.muted, fitMode:c.fitMode||"contain", captions:c.captions||null,
        })),
        layout: { type:layoutType, colSizes, rowSizes },
        syncMode, outputWidth:outW, outputHeight:outH,
      });
      setJob(j);
      let cur=j;
      while (cur.status!=="completed"&&cur.status!=="failed") {
        await new Promise(r=>setTimeout(r,1200));
        cur = await fetchSplitJob(j.id);
        setJob(cur);
      }
      if (cur.status==="failed") throw new Error(cur.error||"Render failed.");
      const blob = await downloadSplitJob(cur.id);
      const a = document.createElement("a");
      a.href=URL.createObjectURL(blob);
      a.download="split-video.mp4";
      a.click();
      URL.revokeObjectURL(a.href);
      setJob(null); setDone(true);
      setTimeout(()=>setDone(false),3000);
    } catch (ex) {
      setError(ex.message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="split-shell">
      {showPreview && (
        <SplitPreviewModal
          cells={cells}
          cellGeoms={cellGeoms}
          outW={outW}
          outH={outH}
          syncMode={syncMode}
          onClose={() => setShowPreview(false)}
        />
      )}
      <header className="split-header">
        <button className="editor-back" onClick={()=>window.close()} type="button">
          <ArrowLeft size={16}/> Close
        </button>
        <div className="split-header-title">
          <Grid2x2 size={18}/>
          <span>Split Screen Editor</span>
          <span className="split-hdr-count">{cells.length} cells</span>
        </div>
        <button
          className="split-preview-btn"
          onClick={() => setShowPreview(true)}
          disabled={!allAssigned}
          type="button"
        >
          <Eye size={15}/> Preview
        </button>
        <button
          className={`primary-action${done?" is-done":""}`}
          onClick={handleExport}
          disabled={exporting||!allAssigned}
          type="button"
        >
          {exporting ? <><LoaderCircle className="spin" size={16}/> Rendering…</>
           : done    ? <><Check size={16}/> Saved!</>
           :            <><Download size={16}/> Render &amp; Download</>}
        </button>
      </header>

      {error && <div className="error-banner">{error}</div>}

      {job && (
        <div className="combine-progress-bar-wrap">
          <div className="combine-progress-label"><span>{job.phase}</span><span>{job.progress}%</span></div>
          <div className="combine-progress-track"><div className="combine-progress-fill" style={{width:`${job.progress}%`}}/></div>
          <div className="combine-progress-msg">{job.message}</div>
        </div>
      )}

      <div className="split-body">
        {/* ── Canvas column ── */}
        <div className="split-main">

          <div className="split-preset-bar">
            <span className="split-preset-lbl">Layout:</span>
            {PRESETS.map(p => {
              const active = p.type===layoutType && p.colSizes.length===colSizes.length && p.rowSizes.length===rowSizes.length;
              return (
                <button key={p.id} className={`spe-btn${active?" active":""}`}
                  onClick={()=>applyPreset(p)} type="button" title={p.label}>
                  <PresetIcon preset={p}/>
                  <span>{p.label}</span>
                </button>
              );
            })}
          </div>

          <div className="split-canvas-wrap">
            <div className="split-canvas" ref={canvasRef} style={{aspectRatio:`${outW} / ${outH}`}}>
              {cellGeoms.map((g,idx) => (
                <div
                  key={cells[idx]?.id||idx}
                  className={`split-cell${selIdx===idx?" is-sel":""}`}
                  style={{left:`${g.x}%`,top:`${g.y}%`,width:`${g.w}%`,height:`${g.h}%`}}
                  onClick={()=>setSelIdx(idx)}
                >
                  {cells[idx]?.clip
                    ? <CellContent cell={cells[idx]} onRemove={()=>updateCell(idx,{clip:null})}/>
                    : <CellEmpty availableClips={availClips} onAssign={clip=>updateCell(idx,{clip})}/>
                  }
                  <span className="split-cell-idx">{idx+1}</span>
                </div>
              ))}
              {dividers.map((div,i) => (
                <div key={i}
                  className={`split-divider${div.orientation==="v"?" sdv":" sdh"}`}
                  style={div.orientation==="v"
                    ? {left:`${div.pos}%`,top:0,bottom:0}
                    : {top:`${div.pos}%`,left:0,right:0}}
                  onMouseDown={e=>startDrag(e,div.orientation,div.idx)}
                />
              ))}
            </div>
          </div>

          <div className="split-res-row">
            <label className="split-res-lbl">Output:</label>
            <select className="split-select" value={outputRes} onChange={e=>setOutputRes(e.target.value)}>
              <option value="1920x1080">1920 × 1080 — Full HD Landscape</option>
              <option value="1280x720">1280 × 720 — HD Landscape</option>
              <option value="1080x1920">1080 × 1920 — Vertical / Stories</option>
              <option value="1080x1080">1080 × 1080 — Square</option>
              <option value="3840x2160">3840 × 2160 — 4K</option>
            </select>
          </div>
        </div>

        {/* ── Sidebar ── */}
        <div className="split-sidebar">

          <div className="split-panel-head">Cell {selIdx+1} — Audio</div>
          {sel && (
            <div className="split-audio-ctrl">
              <button
                className={`split-mute-btn${sel.muted?" is-muted":""}`}
                onClick={()=>updateCell(selIdx,{muted:!sel.muted})}
                type="button"
                title={sel.muted?"Unmute":"Mute"}
              >
                {sel.muted?<VolumeX size={14}/>:<Volume2 size={14}/>}
                <span>{sel.muted?"Muted":"Active"}</span>
              </button>
              <div className="split-vol-row">
                <span className="split-vol-icon"><Volume2 size={12}/></span>
                <input
                  type="range" min={0} max={2} step={0.05}
                  value={sel.muted?0:sel.volume}
                  disabled={sel.muted}
                  className="split-vol-slider"
                  onChange={e=>updateCell(selIdx,{volume:Number(e.target.value)})}
                />
                <span className="split-vol-val">{sel.muted?"—":`${Math.round(sel.volume*100)}%`}</span>
              </div>
              <p className="split-vol-hint">0% = silent · 100% = original · 200% = boosted</p>
            </div>
          )}

          <div className="split-panel-head" style={{marginTop:20}}>Cell {selIdx+1} — Fit Mode</div>
          {sel && (
            <div className="split-fitmode-group">
              {[
                { value:"contain", label:"Contain", title:"Letterbox (keep aspect ratio)" },
                { value:"cover",   label:"Cover",   title:"Crop to fill (no bars)" },
                { value:"stretch", label:"Stretch", title:"Stretch to fill" },
              ].map(opt => (
                <button
                  key={opt.value}
                  className={`split-fitmode-btn${(sel.fitMode||"contain")===opt.value?" active":""}`}
                  onClick={() => updateCell(selIdx, { fitMode: opt.value })}
                  type="button"
                  title={opt.title}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div className="split-panel-head" style={{marginTop:20}}>Cell {selIdx+1} — Captions</div>
          {sel && (
            sel.clip ? (
              <div className="split-cap-area">
                <button
                  className={`split-cap-btn${sel.captions?.enabled?" has-captions":""}`}
                  onClick={() => openCaptionEditorForCell(selIdx)}
                  type="button"
                >
                  <Type size={13}/>
                  {sel.captions?.enabled ? "Edit Captions" : "Add Captions"}
                </button>
                {sel.captions?.enabled && (
                  <div className="split-cap-meta">
                    {sel.captions.segments?.length ?? 0} segments · {sel.captions.effect || "appear"}
                    <button
                      className="split-cap-rm"
                      onClick={() => updateCell(selIdx, { captions: null })}
                      type="button"
                      title="Remove captions"
                    >×</button>
                  </div>
                )}
              </div>
            ) : (
              <p className="split-hint" style={{marginTop:6}}>Assign a clip to add captions.</p>
            )
          )}

          <div className="split-panel-head" style={{marginTop:20}}>Sync Mode</div>
          <div className="split-sync-group">
            {[
              {value:"simultaneous",label:"Simultaneous",desc:"All clips play at t = 0"},
              {value:"staggered",   label:"Sequential",  desc:"Each clip starts when the previous ends"},
            ].map(opt=>(
              <label key={opt.value} className={`split-sync-opt${syncMode===opt.value?" active":""}`}>
                <input type="radio" name="syncMode" value={opt.value}
                  checked={syncMode===opt.value} onChange={()=>setSyncMode(opt.value)}/>
                <div>
                  <div className="split-sync-lbl">{opt.label}</div>
                  <div className="split-sync-desc">{opt.desc}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="split-panel-head" style={{marginTop:20}}>All Cells</div>
          <div className="split-cells-list">
            {cells.map((cell,idx)=>(
              <div key={cell.id}
                className={`split-cell-row${selIdx===idx?" active":""}`}
                onClick={()=>setSelIdx(idx)}>
                <span className="scr-num">{idx+1}</span>
                {cell.clip
                  ? <>
                      <span className="scr-title">{cell.clip.title}</span>
                      <span className="scr-vol">{cell.muted?"🔇":`${Math.round(cell.volume*100)}%`}</span>
                    </>
                  : <span className="scr-empty">— no clip —</span>
                }
              </div>
            ))}
          </div>

          <p className="split-hint">
            Drag the white dividers on the canvas to resize any cell. Click a cell to select it and adjust its volume here.
          </p>
        </div>
      </div>
    </div>
  );
}
