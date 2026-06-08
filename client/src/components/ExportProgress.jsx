import { LoaderCircle } from "lucide-react";

export function ExportProgress({ job }) {
  if (!job) return null;
  const progress = Math.max(0, Math.min(100, Number(job.progress) || 0));

  return (
    <div className="export-progress">
      <div className="export-progress-header">
        <span>
          {job.status === "completed" ? null : <LoaderCircle className="spin" size={18} />}
          {job.phase || "Exporting"}
        </span>
        <strong>{progress}%</strong>
      </div>
      <div className="progress-track" aria-label="Export progress">
        <div className="progress-fill" style={{ width: `${progress}%` }} />
      </div>
      <p>{job.message}</p>
    </div>
  );
}
