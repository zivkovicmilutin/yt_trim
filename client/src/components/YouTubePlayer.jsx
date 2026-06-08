import { useYouTubePlayer } from "../hooks/useYouTubePlayer.js";

export function YouTubePlayer({ videoId, onReady, onStatusChange, onError, debug }) {
  const { containerId } = useYouTubePlayer(videoId, { onReady, onStatusChange, onError });

  return (
    <>
      <div className="player-frame">
        {videoId ? <div id={containerId} /> : <div className="player-placeholder">YouTube player</div>}
      </div>
      {videoId ? (
        <div className="player-debug">
          <span>API: {debug.api}</span>
          <span>Player: {debug.player}</span>
          <span>State: {debug.state}</span>
        </div>
      ) : null}
    </>
  );
}
