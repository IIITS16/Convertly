# FileForge — API Contract Documentation

All API routes (outside health probes) are versioned under `/api/v1` and documented interactively in local dev at `/docs`.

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

## Implemented Endpoints (Phase 2)

| Method | Path | Purpose | Status Codes |
| --- | --- | --- | --- |
| `GET` | `/health/live` | Process liveness probe | `200` |
| `GET` | `/health/ready` | Checks PostgreSQL, Valkey, and SeaweedFS | `200`, `503` |
| `GET` | `/api/v1/capabilities` | Registry-driven v1 operations, presets, retention, and limits | `200` |

## Upcoming Endpoints (Phases 4–5)

| Method | Path | Purpose | Phase |
| --- | --- | --- | --- |
| `POST` | `/api/v1/uploads` | Bounded file upload (cheap size & magic-byte checks only) | Phase 4 |
| `GET` | `/api/v1/uploads/{id}` | Session-authorized uploaded file metadata | Phase 4 |
| `DELETE` | `/api/v1/session/files` | Immediate verified deletion of all session files & outputs | Phase 4 |
| `POST` | `/api/v1/jobs` | Create job (idempotent via `Idempotency-Key`) | Phase 5 |
| `GET` | `/api/v1/jobs/{id}` | Poll job status, honest stage, actual output sizes | Phase 5 |
| `GET` | `/api/v1/jobs/{id}/preview` | Session-authorized output preview stream (images) | Phase 5/6 |
| `GET` | `/api/v1/jobs/{id}/download` | Session-authorized output download | Phase 5 |
| `DELETE` | `/api/v1/jobs/{id}` | Cancel active job or delete job & its objects | Phase 5 |
