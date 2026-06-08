import { createReadStream } from "node:fs";
import { createHttpError } from "../utils/httpError.js";
import {
  finishCombineJobDownload,
  getCombineJob,
  getCombineJobForDownload,
  startCombineJob,
} from "../services/combineService.js";

export async function startCombine(req, res, next) {
  try {
    res.status(202).json(startCombineJob(req.body));
  } catch (err) { next(err); }
}

export async function pollCombine(req, res, next) {
  try {
    res.json(getCombineJob(req.params.id));
  } catch (err) { next(err); }
}

export async function downloadCombine(req, res, next) {
  try {
    const job = getCombineJobForDownload(req.params.id);
    res.setHeader("Content-Disposition", 'attachment; filename="combined-video.mp4"');
    res.setHeader("Content-Type", "video/mp4");
    const stream = createReadStream(job.outputPath);
    stream.on("error", next);
    stream.on("end", () => finishCombineJobDownload(req.params.id).catch(() => {}));
    stream.pipe(res);
  } catch (err) { next(err); }
}
