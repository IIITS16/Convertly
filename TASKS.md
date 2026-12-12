# FileForge — Implementation Tasks Checklist

Status legend: `[x]` Done | `[/]` In Progress | `[ ]` Pending | `[~]` Deferred Post-V1

---

## Phase 0 — Environment, Planning, Lockfiles, CI & Licence Inventory
- [x] Inspect local OS, CPU, RAM, disk space, Git, Docker, Compose, Python, Node, npm, and `uv` availability
- [x] Create `fileforge` repository directory layout (`frontend/`, `backend/`, `workers/`, `infrastructure/`, `docs/`, `.github/workflows/`)
- [x] Save authoritative `MASTER_PLAN.md` in project root
- [x] Verify current stable, mutually compatible PyPI, npm, and Docker image versions & peer dependencies
- [x] Create `IMPLEMENTATION_PLAN.md`, `DECISIONS.md`, and `TASKS.md` aligned with Section 24 amendments
- [x] Create `.env.example` (SeaweedFS S3 settings, separate upload limits, zero secrets) and `.gitignore`
- [x] Create `README.md` with Windows PowerShell and Unix local workflow & prerequisites
- [x] Create `backend/pyproject.toml` and generate cross-platform `backend/uv.lock`
- [x] Create `frontend/package.json` and generate `frontend/package-lock.json`
- [x] Create `docs/LICENCES.md` initial dependency & codec licence inventory
- [x] Create `.github/workflows/ci.yml` (formatting, linting, type checking, unit tests, licence check, Docker Compose config check)
- [x] Run Phase 0 local verification checks (`ruff`, `mypy`, `pytest`, `npm` lint/typecheck/unit test, licence check)
- [x] Initialize clean Git repository and commit Phase 0 milestone (`chore: initialize project and engineering docs`)

## Phase 1 — Docker Infrastructure & Network Isolation
- [x] Start Docker Desktop Linux engine on local workstation
- [x] Author `backend/Dockerfile`, `workers/Dockerfile` (non-root, sanitized), `workers/entrypoint.sh`, and `frontend/Dockerfile`
- [x] Author `docker-compose.yml` with PostgreSQL `17.12-alpine3.24`, Valkey `valkey/valkey:9.2.2-alpine3.25` (`BSD-3-Clause`), SeaweedFS `4.57`, FastAPI API, Celery worker, Celery beat/sweeper, and Next.js frontend
- [x] Configure two Docker networks: `app_ingress` and `internal_backend` (`internal: true`)
- [x] Configure health checks, memory limits (`mem_limit`), persistent dev volumes, and no public Postgres/Valkey/SeaweedFS ports
- [x] Document local SeaweedFS setup, S3 bucket provisioning, health check, and inspection in `docs/OPERATIONS.md`
- [x] Verify `docker compose config`, `docker compose up --build -d`, all services healthy, frontend->API connectivity, and zero internet egress from worker container

## Phase 2 — Backend Foundation & Registry Skeleton
- [x] Implement `backend/app/core/config.py` (Pydantic Settings, separate upload/pixel/page limits, retention settings)
- [x] Implement `backend/app/core/logging.py` (structured JSON logging with secret/path redaction)
- [x] Implement PostgreSQL SQLAlchemy engine/session management & Alembic setup (`backend/migrations/`)
- [x] Implement core models: `anonymous_sessions`, `users` (nullable/placeholder for owner abstraction), `files`, `batches`, `jobs`, `job_inputs`, `job_outputs`, `job_events`
- [x] Implement strict job state machine (`UPLOADING -> QUEUED -> VALIDATING -> PROCESSING -> FINALIZING -> COMPLETED | FAILED | CANCELLED | EXPIRED`)
- [x] Implement `OwnerRef` abstraction & `backend/app/processing/registry.py` capability registry
- [x] Implement FastAPI app factory, `/health/live`, `/health/ready`, `/api/v1/capabilities`, standardized error handlers
- [x] Document API contracts in `docs/API.md` and `docs/SUPPORTED_FORMATS.md`
- [x] Verify Alembic migrations on a fresh database and pass all backend unit/integration tests

## Phase 3 — Frontend Foundation & UX Shell
- [x] Configure Next.js App Router, Tailwind CSS v4, responsive calm design system, accessible components
- [x] Define typed API client & contracts matching the FastAPI OpenAPI schema
- [x] Build Landing page `/` (value prop, searchable v1 tool directory, honest privacy/1h retention summary)
- [x] Build Tool pages `/tools/[tool]` (Image Studio, Target KB, Presets, PDF Merge, PDF Split/Extract, Images-to-PDF) driven by `/api/v1/capabilities`
- [x] Build Job page `/jobs/[jobId]` (polling with backoff, honest stage display, error state, download, "Delete my files now")
- [x] Build before/after comparison slider component and size delta display (reporting increases honestly)
- [x] Verify `eslint`, `tsc --noEmit`, `prettier --check`, Vitest unit tests, and Next.js production container build

## Phase 4 — Upload Security, Anonymous Ownership & Private Storage
- [x] Implement signed `HttpOnly` anonymous session cookie issuance, SHA-256 token hashing, rotation/expiry, and strict `Origin`/CSRF checks
- [x] Implement `StorageBackend` interface and SeaweedFS S3 adapter (`backend/app/storage/`) with private bucket bootstrap
- [x] Implement `POST /api/v1/uploads`, `GET /api/v1/uploads/{id}`, and `GET /api/v1/uploads/{id}/preview` with cheap-only checks (size caps, magic-byte header allowlist, sanitized display name, server-generated storage key, SHA-256)
- [x] Implement bounded streaming upload with verified metadata (no PIL/pypdf imported in API upload inspector)
- [x] Implement per-IP & per-session rate limiting (`slowapi` / Valkey) and quotas
- [x] Implement immediate verified **"Delete my files now"** endpoint (`DELETE /api/v1/session/files`) and periodic cleanup sweeper
- [x] Verify upload security tests (malformed headers, spoofed extensions, path traversal, oversized files, cross-session 401/403 isolation)

## Phase 5 — Job Queue, Celery Reliability & Worker Isolation
- [x] Configure Celery `5.7.0` with `task_acks_late=True`, `task_reject_on_worker_lost=True`, `worker_prefetch_multiplier=1`
- [x] Implement `POST /api/v1/jobs`, `POST /api/v1/jobs/batch`, `GET /api/v1/batches/{id}`, `GET /api/v1/jobs/{id}`, `GET /api/v1/jobs/{id}/download`, `DELETE /api/v1/jobs/{id}` with idempotency keys
- [x] Implement isolated per-attempt temp directory creation/cleanup, sanitized child-process env, resource limits, and timeouts
- [x] Implement orphan/crash recovery, Celery Beat cleanup scheduler, and transient-only retry policy
- [x] Execute mandatory live Docker worker-kill integration test against real worker container (`SIGKILL` mid-flight recovery verified with 1 output, zero duplicates)

## Phase 6 — V1 Image Studio (End-to-End)
- [x] Implement Pillow image engine (`JPEG`, `PNG`, `WebP` decode/encode, decompression-bomb pixel limits, EXIF orientation)
- [x] Implement resize (dimensions/percentage), quality slider, transparency preservation/compositing, metadata strip/preserve toggle
- [x] Implement **target-size compression** (iterative quality/scale search toward target KB with honest unreachable reporting)
- [x] Implement photo & signature presets (editable dimensions & target KB)
- [x] Implement batch image processing with per-item partial failure reporting
- [x] Create deterministic legal image test fixtures and verify every advertised format pair, transparency, oversized dimensions, and malformed inputs

## Phase 7 — V1 PDF Studio (Merge, Split/Extract, Images-to-PDF)
- [x] Implement `pypdf` PDF validation (encryption detection, page-count cap, malformed PDF rejection; no password bypass)
- [x] Implement PDF merge (ordered input validation, page count verification)
- [x] Implement PDF split / page-range extraction
- [x] Implement Images-to-PDF (`Pillow` + `pypdf` validation)
- [x] Create deterministic PDF fixtures and verify page count, ordering, readability, encrypted/malformed rejections

## Phase 11 — Security Verification & Hardening
- [x] Complete `docs/SECURITY.md` checklist and audit headers, CORS, CSRF, rate limits, quotas, log redaction, and worker isolation
- [x] Verify dependency vulnerability and licence inventory checks in CI (`pip-licenses`, `license-checker-rseidelsohn`)
- [x] Implement full Playwright E2E test suite (upload -> convert/compress -> poll -> comparison slider -> download -> verify real downloaded file -> verified deletion)
- [x] Re-verify cleanup sweeper and cross-session authorization isolation

## Phase 12 — Deployment Preparation (No Public Deploy Without Approval)
- [x] Prepare `docker-compose.prod.yml` / reverse proxy (`Caddy` TLS config in `infrastructure/docker/Caddyfile`, `.env.prod.example`)
- [x] Document production PostgreSQL backup/restore, managed S3 config, secrets plan, monitoring, resource sizing, and rollback in `docs/OPERATIONS.md`
- [x] Final release checklist review (`MASTER_PLAN.md` Section 22) — prepared locally; public deployment remains gated on explicit human approval

## Post-V1 Deferred Backlog
- [~] Office document conversion (LibreOffice isolated worker: DOCX/PPTX/XLSX/TXT -> PDF)
- [~] Audio & Video conversion (FFmpeg + ffprobe profiles + codec licence review)
- [~] PDF page rendering (`pypdfium2`), rotate, reorder, safe optimization
- [~] User accounts, persistent dashboard `/dashboard`, settings `/settings`, batch ZIP archive downloads
- [~] AVIF / HEIC-to-JPG after codec support and licensing review
