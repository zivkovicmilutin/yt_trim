import {
  finishTrimJobDownload,
  getTrimJob,
  getTrimJobDownload,
  startTrimJob
} from "../services/trimJobService.js";

export function createTrimJob(req, res, next) {
  try {
    res.status(202).json(startTrimJob(req.body));
  } catch (error) {
    next(error);
  }
}

export function readTrimJob(req, res, next) {
  try {
    res.json(getTrimJob(req.params.jobId));
  } catch (error) {
    next(error);
  }
}

export function downloadTrimJob(req, res, next) {
  try {
    const job = getTrimJobDownload(req.params.jobId);
    res.download(job.outputPath, job.filename, async (error) => {
      await finishTrimJobDownload(req.params.jobId);
      if (error && !res.headersSent) next(error);
    });
  } catch (error) {
    next(error);
  }
}
