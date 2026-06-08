const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";

export async function fetchMetadata(url) {
  const response = await fetch(`${apiBaseUrl}/api/video/metadata`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url })
  });

  return readJsonResponse(response);
}

export async function startTrimJob(payload) {
  const response = await fetch(`${apiBaseUrl}/api/trim`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  return readJsonResponse(response);
}

export async function fetchTrimJob(jobId) {
  const response = await fetch(`${apiBaseUrl}/api/trim/${jobId}`);
  return readJsonResponse(response);
}

export async function downloadTrimJob(jobId) {
  const response = await fetch(`${apiBaseUrl}/api/trim/${jobId}/download`);

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Failed to download clip.");
  }
  return response.blob();
}

export async function transcribeCaptions(payload) {
  const response = await fetch(`${apiBaseUrl}/api/captions/transcribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  return readJsonResponse(response);
}

export async function uploadFont(payload) {
  const response = await fetch(`${apiBaseUrl}/api/captions/upload-font`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  return readJsonResponse(response);
}

export function uploadVideoFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("video", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${apiBaseUrl}/api/video/upload`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };

    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(body);
        else reject(new Error(body.error || "Upload failed."));
      } catch {
        reject(new Error("Upload failed."));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during upload."));
    xhr.send(formData);
  });
}

export async function startCombineJob(payload) {
  const response = await fetch(`${apiBaseUrl}/api/combine/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return readJsonResponse(response);
}

export async function fetchCombineJob(jobId) {
  const response = await fetch(`${apiBaseUrl}/api/combine/${jobId}`);
  return readJsonResponse(response);
}

export async function downloadCombineJob(jobId) {
  const response = await fetch(`${apiBaseUrl}/api/combine/${jobId}/download`);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Failed to download combined video.");
  }
  return response.blob();
}

export async function startSplitJob(payload) {
  const response = await fetch(`${apiBaseUrl}/api/split/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return readJsonResponse(response);
}

export async function fetchSplitJob(jobId) {
  const response = await fetch(`${apiBaseUrl}/api/split/${jobId}`);
  return readJsonResponse(response);
}

export async function downloadSplitJob(jobId) {
  const response = await fetch(`${apiBaseUrl}/api/split/${jobId}/download`);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Failed to download split video.");
  }
  return response.blob();
}

async function readJsonResponse(response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed.");
  return body;
}
