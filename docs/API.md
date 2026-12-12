# FileForge — API Contract Documentation

All API routes (outside health probes) are versioned under `/api/v1` and documented interactively in local development at `/docs` (`APP_ENV != production`).

## Error Envelope
Every non-2xx API error returns a redacted JSON structure without filesystem paths or stack traces:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable safe summary.",
    "request_id": "uuid-v4",
    "details": {}
  }
}
```

## Implemented Endpoints (V1)

| Method | Path | Purpose | Status Codes |
| --- | --- | --- | --- |
| `GET` | `/health/live` | Process liveness probe | `200` |
| `GET` | `/health/ready` | Checks PostgreSQL, Valkey, and SeaweedFS connectivity | `200`, `503` |
| `GET` | `/api/v1/capabilities` | Registry-driven v1 operations, presets, retention, and limits | `200` |
| `GET` | `/api/v1/session` | Inspect active anonymous session status (`404`/unissued when empty) | `200` |
| `POST` | `/api/v1/session/rotate` | Issue or rotate signed `HttpOnly` anonymous session + CSRF token | `200` |
| `DELETE` | `/api/v1/session/files` | Verified immediate purge of all uploaded inputs and generated outputs for the session | `200` |
| `POST` | `/api/v1/uploads` | Bounded streaming upload (cheap byte cap, extension/magic-byte check, quarantine key) | `201`, `400`, `413`, `415`, `429` |
| `GET` | `/api/v1/uploads/{file_id}` | Session-authorized uploaded file metadata | `200`, `401`, `403`, `404` |
| `GET` | `/api/v1/uploads/{file_id}/preview` | Session-authorized image upload preview stream | `200`, `401`, `403`, `404` |
| `POST` | `/api/v1/jobs` | Enqueue single conversion/PDF job (idempotent via `Idempotency-Key`) | `201`, `400`, `401`, `403`, `409`, `429` |
| `POST` | `/api/v1/jobs/batch` | Enqueue independent per-file batch jobs for uniform image operations | `201`, `400`, `401`, `403`, `429` |
| `GET` | `/api/v1/batches/{batch_id}` | Poll batch aggregate progress and child job states | `200`, `401`, `403`, `404` |
| `GET` | `/api/v1/jobs/{job_id}` | Poll job status, honest stage, actual output sizes, and error taxonomy | `200`, `401`, `403`, `404` |
| `GET` | `/api/v1/jobs/{job_id}/preview` | Session-authorized output preview stream (`image/*`) | `200`, `401`, `403`, `404` |
| `GET` | `/api/v1/jobs/{job_id}/download` | Session-authorized `attachment` output download | `200`, `401`, `403`, `404` |
| `DELETE` | `/api/v1/jobs/{job_id}` | Verified deletion of a job and its associated output objects | `200`, `401`, `403`, `404` |
