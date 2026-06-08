import { LoaderCircle, Search, Upload, Youtube } from "lucide-react";
import { useRef, useState } from "react";
import { uploadVideoFile } from "../services/api.js";
import { isValidYouTubeUrl } from "../utils/validation.js";

export function VideoLoader({ onYouTubeSubmit, onLocalLoad, loading }) {
  const [mode,     setMode]     = useState("youtube"); // "youtube" | "upload"
  const [ytValue,  setYtValue]  = useState("");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef(null);

  const ytValid = isValidYouTubeUrl(ytValue);

  function submitYt(e) {
    e.preventDefault();
    if (!ytValid || loading) return;
    onYouTubeSubmit(ytValue.trim());
  }

  async function handleFile(file) {
    if (!file) return;
    setUploadError("");
    setUploading(true);
    setProgress(0);
    try {
      const result = await uploadVideoFile(file, setProgress);
      onLocalLoad(result);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }

  return (
    <div className="video-loader-shell">
      {/* Source toggle */}
      <div className="source-tabs">
        <button
          type="button"
          className={`source-tab${mode === "youtube" ? " is-active" : ""}`}
          onClick={() => setMode("youtube")}
        >
          <Youtube size={15} /> YouTube URL
        </button>
        <button
          type="button"
          className={`source-tab${mode === "upload" ? " is-active" : ""}`}
          onClick={() => setMode("upload")}
        >
          <Upload size={15} /> Upload video
        </button>
      </div>

      {mode === "youtube" && (
        <form className="video-loader" onSubmit={submitYt}>
          <input
            value={ytValue}
            onChange={e => setYtValue(e.target.value)}
            placeholder="Paste a YouTube URL"
            aria-label="YouTube URL"
          />
          <button disabled={!ytValid || loading} type="submit">
            {loading ? <LoaderCircle className="spin" size={18} /> : <Search size={18} />}
            Load
          </button>
        </form>
      )}

      {mode === "upload" && (
        <div className="upload-zone-wrapper">
          <div
            className={`upload-zone${dragging ? " is-over" : ""}${uploading ? " is-uploading" : ""}`}
            onClick={() => !uploading && fileInputRef.current?.click()}
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            {uploading ? (
              <>
                <LoaderCircle className="spin upload-zone-icon" size={28} />
                <span className="upload-zone-label">Uploading… {progress}%</span>
                <div className="upload-progress-bar">
                  <div className="upload-progress-fill" style={{ width: `${progress}%` }} />
                </div>
              </>
            ) : (
              <>
                <Upload className="upload-zone-icon" size={28} />
                <span className="upload-zone-label">Drop video here or click to browse</span>
                <span className="upload-zone-hint">MP4, MOV, AVI, MKV, WEBM — up to 4 GB</span>
              </>
            )}
          </div>
          {uploadError && <p className="upload-error">{uploadError}</p>}
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp4,.mov,.avi,.mkv,.webm,.m4v"
            style={{ display: "none" }}
            onChange={e => { handleFile(e.target.files[0]); e.target.value = ""; }}
          />
        </div>
      )}
    </div>
  );
}
