# FileForge — API Contract Documentation

> **Status:** Phase 0 Baseline. Full OpenAPI-backed schemas and examples will be generated and documented in **Phase 2** and updated through **Phase 7**.

## Planned Endpoints (V1)

| Method | Path | Purpose | Phase |
| --- | --- | --- | --- |
| `GET` | `/health/live` | Process liveness probe | Phase 2 |
| `GET` | `/health/ready` | Database, Redis, and SeaweedFS readiness probe | Phase 2 |
| `GET` | `/api/v1/capabilities` | Registry-driven supported v1 formats, presets, and limits | Phase 2 |
| `POST` | `/api/v1/uploads` | Bounded upload / presigned upload initiation (cheap checks only) | Phase 4 |
| `GET` | `/api/v1/uploads/{id}` | Session-authorized file metadata | Phase 4 |
| `POST` | `/api/v1/jobs` | Create conversion/compression job with idempotency support | Phase 5 |
| `GET` | `/api/v1/jobs/{id}` | Poll job status, honest stage, actual output sizes | Phase 5 |
| `GET` | `/api/v1/jobs/{id}/download` | Session-authorized output download | Phase 5 |
| `DELETE` | `/api/v1/jobs/{id}` | Cancel/delete job and verify deletion of associated objects | Phase 4/5 |
| `DELETE` | `/api/v1/session/files` | "Delete my files now" immediate verified purge for active session | Phase 4 |
