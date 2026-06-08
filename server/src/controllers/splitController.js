import { createReadStream } from "node:fs";
import { finishSplitJobDownload, getSplitJob, getSplitJobForDownload, startSplitJob } from "../services/splitService.js";

export async function startSplit(req, res, next) {
  try { res.status(202).json(startSplitJob(req.body)); } catch (err) { next(err); }
}

export async function pollSplit(req, res, next) {
  try { res.json(getSplitJob(req.params.id)); } catch (err) { next(err); }
}

export async function downloadSplit(req, res, next) {
  try {
    const job = getSplitJobForDownload(req.params.id);
    res.setHeader("Content-Disposition", 'attachment; filename="split-video.mp4"');
    res.setHeader("Content-Type", "video/mp4");
    const stream = createReadStream(job.outputPath);
    stream.on("error", next);
    stream.on("end", () => finishSplitJobDownload(req.params.id).catch(() => {}));
    stream.pipe(res);
  } catch (err) { next(err); }
}
