import { useEffect, useId, useRef } from "react";

let apiPromise;

export function useYouTubePlayer(videoId, { onReady, onStatusChange, onError } = {}) {
  const reactId = useId();
  const containerId = `youtube-player-${reactId.replace(/:/g, "")}`;
  const playerRef = useRef(null);

  useEffect(() => {
    if (!videoId) return undefined;
    let cancelled = false;

    onStatusChange?.({ api: "loading", player: "creating", state: "unstarted" });

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        console.info("[YouTubePlayer] IFrame API loaded");
        playerRef.current?.destroy?.();
        playerRef.current = new YT.Player(containerId, {
          videoId,
          playerVars: {
            controls: 1,
            enablejsapi: 1,
            modestbranding: 1,
            origin: window.location.origin,
            playsinline: 1,
            rel: 0
          },
          events: {
            onReady: (event) => {
              console.info("[YouTubePlayer] ready", { videoId });
              onStatusChange?.({ api: "loaded", player: "ready", state: "cued" });
              onReady?.(event.target);
            },
            onStateChange: (event) => {
              const state = getPlayerStateLabel(event.data);
              console.info("[YouTubePlayer] state", state);
              onStatusChange?.({ api: "loaded", player: "ready", state });
            },
            onError: (event) => {
              const message = getPlayerErrorMessage(event.data);
              console.error("[YouTubePlayer] error", { code: event.data, message });
              onError?.(message);
              onStatusChange?.({ api: "loaded", player: "error", state: message });
            }
          }
        });
      })
      .catch((error) => {
        console.error("[YouTubePlayer] API load failed", error);
        onError?.(error.message);
        onStatusChange?.({ api: "error", player: "not created", state: error.message });
      });

    return () => {
      cancelled = true;
      playerRef.current?.destroy?.();
      playerRef.current = null;
      onReady?.(null);
      onStatusChange?.({ api: "loaded", player: "destroyed", state: "unmounted" });
    };
  }, [containerId, videoId, onError, onReady, onStatusChange]);

  return { containerId };
}

function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => {
      reject(new Error("YouTube IFrame API did not load. Check network access to youtube.com."));
    }, 15000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      previousCallback?.();
      resolve(window.YT);
    };

    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error("Failed to load YouTube IFrame API script."));
    };
    document.body.appendChild(script);
  });

  return apiPromise;
}

function getPlayerStateLabel(state) {
  return (
    {
      "-1": "unstarted",
      0: "ended",
      1: "playing",
      2: "paused",
      3: "buffering",
      5: "cued"
    }[state] || `unknown (${state})`
  );
}

function getPlayerErrorMessage(code) {
  return (
    {
      2: "Invalid YouTube video id or URL parameter.",
      5: "This video cannot play in the HTML5 player.",
      100: "Video not found, private, or removed.",
      101: "The owner does not allow embedded playback.",
      150: "The owner does not allow embedded playback."
    }[code] || `YouTube player error ${code}.`
  );
}
