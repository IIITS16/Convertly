# FileForge — Architecture & Engineering Decisions

This log records all major architectural, security, dependency, and scope decisions for FileForge, incorporating the authoritative review amendments in `MASTER_PLAN.md` Section 24 (12 December 2026).

---

## ADR-001: Modular Monolith + Isolated Background Worker
- **Status:** Accepted
- **Context:** Splitting every converter into separate microservices early adds deployment, networking, and schema coordination overhead.
- **Decision:** Build a FastAPI modular monolith (`backend/app`) paired with separate Celery worker processes (`workers/`, invoking modular `app/processing/*` engines) sharing PostgreSQL, Redis, and SeaweedFS.
- **Consequences:** Simpler local development and atomic DB transactions while preserving clean engine interfaces and independent container isolation for untrusted file processing.

## ADR-002: SeaweedFS (`4.57`) via S3 Gateway Replacing MinIO
- **Status:** Accepted (supersedes MinIO reference in `MASTER_PLAN.md` Section 15)
- **Context:** Section 24.1 mandates SeaweedFS for local S3-compatible object storage and forbids MinIO in Compose, docs, and env templates.
- **Decision:** Use `chrislusf/seaweedfs:4.57` (Apache-2.0) running `weed server` with its S3 gateway (`port 8333`) behind an abstract `StorageBackend` adapter in `backend/app/storage/`. Use `S3_ENDPOINT_URL=http://seaweedfs:8333` in `.env.example`.
- **Consequences:** Avoids MinIO licensing/deprecation issues and keeps production S3 migration trivial via the storage adapter.

## ADR-003: Narrow V1 Scope (Images + Basic PDF Merge/Split/Images-to-PDF)
- **Status:** Accepted (supersedes broader MVP lists in `MASTER_PLAN.md` Sections 4.2–4.4, 5.1)
- **Context:** Section 24.2 narrows v1 to reliable core operations rather than shipping half-tested converters or accounts.
- **Decision:**
  - **V1 includes:** JPEG/PNG/WebP conversion, resize, quality compression, target-size compression, photo/signature presets, transparency handling, metadata stripping/preservation, batch image processing, clipboard paste, before/after comparison slider, verified "Delete my files now", PDF merge, PDF split/extract pages, and Images-to-PDF.
  - **Deferred post-v1:** User accounts, dashboard/history pages, Office conversion (LibreOffice), Audio/Video conversion (FFmpeg), PDF page rendering/rotate/reorder/optimize, OCR, and AVIF/HEIC (pending codec/licence checks).
- **Consequences:** Ensures every visible UI tool has complete backend tests, strict limits, and real file validation.

## ADR-004: Anonymous Ownership (`anonymous_sessions`) & CSRF Protection from Phase 4
- **Status:** Accepted (Section 24.3 & 24.6)
- **Context:** Unguessable UUIDs are not authorization. Even anonymous visitors must own only their own uploads and jobs.
- **Decision:**
  - Issue a cryptographically random token on first visit via a signed `HttpOnly` cookie (`SameSite=Lax`, `Secure` when `APP_ENV=production`).
  - Store only the SHA-256 hash (`token_hash`) in PostgreSQL `anonymous_sessions` with `expires_at` and `revoked_at`.
  - Introduce an `OwnerRef` abstraction on `files` and `jobs` (`owner_type`, `owner_id`) so authenticated `users` can be added post-v1 without redesigning ownership checks.
  - Enforce strict `Origin` header validation + CSRF token strategy on cookie-authenticated state-changing requests.
- **Consequences:** Ownership checks (`403`/`404`) and immediate deletion work cleanly from the very first upload.

## ADR-005: Cheap API Checks & Two-Network Worker Isolation
- **Status:** Accepted (Section 24.4 & 24.5)
- **Context:** Parsing untrusted files inside the internet-facing API exposes secrets and public ingress to parser vulnerabilities.
- **Decision:**
  - **API process:** Enforces byte-size caps (`MAX_IMAGE_UPLOAD_BYTES=20971520`, `MAX_PDF_UPLOAD_BYTES=52428800`) and a minimal magic-byte header allowlist only. Never decodes images or parses PDFs.
  - **Docker networks:** Split Compose into `app_ingress` (`frontend`, `backend`) and `internal_backend` (`internal: true`, attached to `postgres`, `redis`, `seaweedfs`, `backend`, `worker`). `worker` attaches ONLY to `internal_backend`, runs non-root with no Docker socket, no host home mounts, and verified zero internet egress.
  - **Subprocess isolation:** Any child processing tool receives a sanitized environment with zero DB/Redis/S3 credentials.
- **Consequences:** Compromising a file parser in the worker cannot exfiltrate data over the internet or touch host Docker control planes.

## ADR-006: Permissive-First Processing Engines (`Pillow` + `pypdf`)
- **Status:** Accepted (Section 3.3, 24.10)
- **Context:** Ghostscript and PyMuPDF carry AGPL/commercial licensing obligations; `img2pdf` carries LGPLv3; `libvips` carries LGPL-2.1+.
- **Decision:**
  - Use **Pillow `13.0.0`** (`MIT-CMU`) for v1 image conversion, resize, quality compression, target-size compression, EXIF handling, and Images-to-PDF generation.
  - Use **pypdf `7.3.1`** (`BSD-3-Clause`) for v1 PDF merge, split/extract, page count/encryption validation.
  - Explicitly exclude Ghostscript, PyMuPDF, `img2pdf`, and `libvips` from v1. Record `pypdfium2` (`Apache-2.0 OR BSD-3-Clause` + Chromium/PDFium third-party notices) as the candidate when PDF page rendering is introduced post-v1.
- **Consequences:** Minimizes copyleft obligations across v1 processing dependencies while satisfying every v1 feature cleanly.

## ADR-007: Backend Dependency Compatibility Pins (`Python 3.13` + `uv.lock`)
- **Status:** Accepted
- **Context:** Packages must be current stable and mutually compatible, with a committed lockfile in Phase 0 (Section 24.7).
- **Decision:** Target Python `>=3.13,<3.14` with `fastapi==0.168.0`, `pydantic==2.14.4`, `sqlalchemy==2.1.10`, `alembic==1.20.1`, `psycopg[binary]==3.3.10`, `celery[redis]==5.7.0`, `redis==8.2.0` (verified compatible with `kombu 5.7.0`'s `redis>=6.4.0,<9.0.0` constraint), `boto3==1.44.23`, `pillow==13.0.0`, `pypdf==7.3.1`, `ruff==0.17.7`, `mypy==2.4.1`, `pytest==9.2.0`, `pip-licenses==6.0.1`, locked via `backend/uv.lock`.
- **Consequences:** Avoids solver surprises across Windows development and Linux Docker builds.

## ADR-008: Frontend Dependency Compatibility Pins (`TypeScript 5.9.3` & `ESLint 9.39.5`)
- **Status:** Accepted
- **Context:** Checking npm registry metadata on 12 December 2026 showed `typescript@7.0.2` and `eslint@10.17.0` are latest on npm, **however** `eslint-config-next@16.5.1` requires `typescript <6.1.0`, `typescript-eslint@8.56.0` requires `typescript <6.0.0`, and `eslint-plugin-react@7.37.0` requires `eslint <=9.x`.
- **Decision:** Pin `next@16.5.1`, `react@19.3.1`, `react-dom@19.3.1`, `tailwindcss@4.3.5`, `typescript@5.9.3` (`<6.0.0`), and `eslint@9.39.5` (`<10.0.0`), locked via `frontend/package-lock.json`.
- **Consequences:** Zero peer-dependency conflicts under `npm ci` in Node 24 and CI.

## ADR-009: Valkey (`BSD-3-Clause`) Selected Over Redis 8 for Queue Broker
- **Status:** Accepted (User-approved Phase 0 review decision, 12 December 2026)
- **Context:** `MASTER_PLAN.md` lists Redis for the Celery broker/cache, while Section 24.10 prioritizes permissively licensed components. Redis 8 is tri-licensed (`RSALv2 / SSPLv1 / AGPLv3`), whereas `valkey/valkey:9.2.2-alpine3.25` is `BSD-3-Clause` and wire-compatible with Celery and `redis-py`.
- **Decision:** Run **`valkey/valkey:9.2.2-alpine3.25`** (`BSD-3-Clause`) as the `valkey` service container in Docker Compose while continuing to use the `redis==8.2.0` Python client (`MIT`) and Celery's Redis transport (`redis://valkey:6379/...`).
- **Consequences:** Full protocol compatibility with Celery and `slowapi` rate limiting with an unambiguous permissive `BSD-3-Clause` server licence for commercial SaaS deployment.

## ADR-010: Polling First & Celery Late-Ack Idempotency
- **Status:** Accepted (Section 24.8 & 24.9)
- **Context:** SSE adds connection/proxy complexity before UX needs are measured; late acknowledgement in Celery can redeliver tasks after worker death.
- **Decision:** Start with exponential-backoff HTTP polling on `GET /api/v1/jobs/{id}` using honest stage labels (`VALIDATING`, `PROCESSING`, `FINALIZING`). Configure Celery with `task_acks_late=True`, `task_reject_on_worker_lost=True`, `worker_prefetch_multiplier=1`, and `broker_transport_options={"visibility_timeout": JOB_TIMEOUT_SECONDS + 30}` (150s default instead of Kombu's 3600s default, paired with `recover_orphaned_jobs` for dead containers), backed by an idempotent DB state machine and attempt-scoped storage keys.
- **Consequences:** Safe recovery under worker crashes without exposing partial outputs or duplicate completions.
