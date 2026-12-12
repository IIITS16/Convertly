import type {
  ApiErrorEnvelope,
  BatchJobsResponse,
  CapabilitiesResponse,
  CreateBatchJobsRequest,
  CreateJobRequest,
  DeleteVerificationResponse,
  JobResponse,
  UploadedFileResponse,
} from "./api-types";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export function getApiBaseUrl(): string {
  if (typeof window === "undefined") {
    return (
      process.env.INTERNAL_API_BASE_URL ||
      process.env.NEXT_PUBLIC_API_BASE_URL ||
      "http://localhost:8000"
    );
  }
  return process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
}

function getCookieValue(name: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

async function parseErrorResponse(res: Response): Promise<never> {
  let code = "HTTP_ERROR";
  let message = `Request failed (${res.status}).`;
  let requestId: string | undefined;
  try {
    const body = (await res.json()) as Partial<ApiErrorEnvelope>;
    if (body?.error) {
      code = body.error.code || code;
      message = body.error.message || message;
      requestId = body.error.request_id;
    }
  } catch {
    // Keep generic error message when body is non-JSON.
  }
  throw new ApiClientError(res.status, code, message, requestId);
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const csrfToken = getCookieValue("fileforge_csrf");
  if (csrfToken && init.method && init.method !== "GET") {
    headers.set("X-CSRF-Token", csrfToken);
  }
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });
  if (!res.ok) {
    return parseErrorResponse(res);
  }
  return (await res.json()) as T;
}

export async function ensureAnonymousSession(): Promise<void> {
  await requestJson<{ status: string }>("/api/v1/session", { method: "GET" });
}

export async function fetchCapabilities(): Promise<CapabilitiesResponse> {
  return requestJson<CapabilitiesResponse>("/api/v1/capabilities", {
    method: "GET",
    cache: "no-store",
  });
}

export function uploadFileWithProgress(
  file: File,
  kindHint: "image" | "pdf" | "auto",
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<UploadedFileResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${getApiBaseUrl()}/api/v1/uploads?kind=${encodeURIComponent(kindHint)}`);
    xhr.withCredentials = true;
    const csrfToken = getCookieValue("fileforge_csrf");
    if (csrfToken) {
      xhr.setRequestHeader("X-CSRF-Token", csrfToken);
    }

    const handleAbort = () => xhr.abort();
    if (signal) {
      if (signal.aborted) {
        reject(new DOMException("Upload cancelled", "AbortError"));
        return;
      }
      signal.addEventListener("abort", handleAbort, { once: true });
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener("abort", handleAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as UploadedFileResponse);
        } catch {
          reject(new ApiClientError(xhr.status, "INVALID_JSON", "Unexpected server response."));
        }
        return;
      }
      let code = "UPLOAD_FAILED";
      let msg = `Upload rejected (${xhr.status}).`;
      let reqId: string | undefined;
      try {
        const parsed = JSON.parse(xhr.responseText) as Partial<ApiErrorEnvelope>;
        if (parsed?.error) {
          code = parsed.error.code || code;
          msg = parsed.error.message || msg;
          reqId = parsed.error.request_id;
        }
      } catch {
        // Fallback generic message.
      }
      reject(new ApiClientError(xhr.status, code, msg, reqId));
    };

    xhr.onerror = () => {
      signal?.removeEventListener("abort", handleAbort);
      reject(new ApiClientError(0, "NETWORK_ERROR", "Network error while uploading file."));
    };

    xhr.onabort = () => {
      signal?.removeEventListener("abort", handleAbort);
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    const formData = new FormData();
    formData.append("file", file, file.name);
    xhr.send(formData);
  });
}

export async function createJob(
  payload: CreateJobRequest,
  idempotencyKey?: string,
): Promise<JobResponse> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  return requestJson<JobResponse>("/api/v1/jobs", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
}

export async function createBatchJobs(
  payload: CreateBatchJobsRequest,
  idempotencyKey?: string,
): Promise<BatchJobsResponse> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  return requestJson<BatchJobsResponse>("/api/v1/jobs/batch", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
}

export async function fetchJob(jobId: string): Promise<JobResponse> {
  return requestJson<JobResponse>(`/api/v1/jobs/${encodeURIComponent(jobId)}`, {
    method: "GET",
    cache: "no-store",
  });
}

export async function fetchBatchJobs(batchId: string): Promise<BatchJobsResponse> {
  return requestJson<BatchJobsResponse>(`/api/v1/batches/${encodeURIComponent(batchId)}`, {
    method: "GET",
    cache: "no-store",
  });
}

export async function deleteOrCancelJob(jobId: string): Promise<DeleteVerificationResponse> {
  return requestJson<DeleteVerificationResponse>(`/api/v1/jobs/${encodeURIComponent(jobId)}`, {
    method: "DELETE",
  });
}

export async function deleteAllSessionFiles(): Promise<DeleteVerificationResponse> {
  return requestJson<DeleteVerificationResponse>("/api/v1/session/files", {
    method: "DELETE",
  });
}

export function getJobDownloadUrl(jobId: string): string {
  return `${getApiBaseUrl()}/api/v1/jobs/${encodeURIComponent(jobId)}/download`;
}

export function getJobPreviewUrl(jobId: string): string {
  return `${getApiBaseUrl()}/api/v1/jobs/${encodeURIComponent(jobId)}/preview`;
}

export function getUploadPreviewUrl(fileId: string): string {
  return `${getApiBaseUrl()}/api/v1/uploads/${encodeURIComponent(fileId)}/preview`;
}
