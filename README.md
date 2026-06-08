# YouTube Trimmer

A local web app for selecting and exporting clips from YouTube videos.

## Requirements

- Node.js 18+
- `yt-dlp` installed and available on the host machine
- `ffmpeg` installed and available on the host machine

The backend calls `yt-dlp` and `ffmpeg` with `child_process.spawn`; it does not expose arbitrary shell execution.

## Setup

```bash
cp .env.example server/.env
npm install --prefix server
npm install --prefix client
```

If your binaries are not on `PATH`, set `YTDLP_BIN` and `FFMPEG_BIN` in `server/.env`.

## Run

Backend:

```bash
npm --prefix server run dev
```

Frontend:

```bash
npm --prefix client run dev
```

Open `http://localhost:5173`.

## API

- `POST /api/video/metadata` with `{ "url": "https://www.youtube.com/watch?v=..." }`
- `POST /api/trim` with `{ "url": "...", "startTime": 10, "endTime": 20, "format": "mp4", "quality": "720", "socialFormat": { "preset": "instagram_reel", "fit": "crop" }, "captions": { "text": "Line one\nLine two", "font": "Arial", "fontColor": "#ffffff", "accentColor": "#ff2d55", "effect": "highlight", "placement": "bottom" } }` starts an export job
- `POST /api/captions/transcribe` with `{ "url": "...", "startTime": 10, "endTime": 20, "quality": "360" }` extracts selected audio and returns Whisper timestamped caption segments
- `GET /api/trim/:jobId` returns job phase, message, status, and progress
- `GET /api/trim/:jobId/download` downloads the finished MP4

## Notes

- Temporary files are written to `server/temp` by default and cleaned after each trim request.
- Clip length is limited by `MAX_CLIP_DURATION_SECONDS`.
- Source video duration is unlimited by default. Set `MAX_SOURCE_DURATION_SECONDS` to a positive number if you want to reject long sources.
- Export first tries a fast FFmpeg remote trim from a direct yt-dlp media URL. If that fails, it falls back to yt-dlp `--download-sections`.
- Social export presets support original, Instagram square/portrait/story/reel, TikTok, YouTube Shorts, and landscape. Fit modes are crop, padding, and stretch.
- Caption exports support manual timed lines, fonts, colors, lower/center/top placement, and trend presets: appear, highlight, bold creator, minimal, and classic subtitles.
- Speech-synced captions require a local Whisper-compatible CLI. Install one and configure `WHISPER_BIN` / `WHISPER_MODEL` in `server/.env`.
- Download availability depends on YouTube, yt-dlp support, regional restrictions, and local codecs.
