# FileForge — Implementation Plan

**Source of Truth:** [MASTER_PLAN.md](./MASTER_PLAN.md) (including Section 24 Review Amendments dated 12 December 2026)  
**Current Phase:** Phase 0 — Environment, Planning, Lockfiles, CI & Licence Inventory

---

## 1. Local Environment Inspection (12 December 2026)

| Component | Observed Value | Status / Notes |
| --- | --- | --- |
| Operating System | Windows 11 Home Single Language (64-bit, Build 26300) | Supported |
| CPU | 12 logical processors | Adequate |
| Memory (RAM) | ~15.69 GiB total (`16,453,060 KB`); ~4.56 GiB free (`4,783,876 KB`) at inspection | **Tight headroom** — apply explicit Docker container memory caps |
| Disk (`C:`) | ~88.6 GiB free (`95,135,797,248` bytes) | Adequate; keep images lean |
| Git | `2.51.0.windows.2` (global user/email set) | Ready |
| Docker Engine / CLI | Docker `29.8.0`, Compose `v5.5.1`, WSL 2 (`Ubuntu`) | **Daemon stopped** (`dockerDesktopLinuxEngine` pipe not running) — must start Docker Desktop before Phase 1 |
| Python | `3.13.7` (`pip 25.2`) | Supported (`>=3.11`) |
| `uv` | Not installed globally | Phase 0 generates `backend/uv.lock` cleanly in isolated tooling; install `uv` globally or in dev env for local commands |
| Node.js / npm | Node `v24.12.0`, npm `11.6.2` | Supported (`>=20.9` / `>=24`) |
| GitHub CLI (`gh`) | `2.98.0` | Ready |

---

## 2. V1 Target Architecture

FileForge follows a **modular monolith** architecture with an API service and an isolated background worker service sharing PostgreSQL, Redis, and SeaweedFS (S3 gateway).

```text
  [Browser]
      │  HTTPS/HTTP (Ingress)
      ▼
┌─────────────────────────────────┐
│ frontend (Next.js 16 + React 19)│   Network: app_ingress
└───────────────┬─────────────────┘
                │ /api/v1/* + HttpOnly signed session cookie
                ▼
┌─────────────────────────────────┐
│ backend (FastAPI 0.168)         │   Networks: app_ingress + internal_backend
│  - Size & magic-byte checks ONLY│
│  - Anonymous session + CSRF     │
│  - Registry-driven capabilities │
└────┬──────────┬──────────┬──────┘
     │          │          │  Network: internal_backend (internal: true, NO internet egress)
     ▼          ▼          ▼
┌─────────┐ ┌───────┐ ┌──────────────────┐
│Postgres │ │ Redis │ │ SeaweedFS (S3)   │
│17.12    │ │ 8.6   │ │ 4.57 (private)   │
└────▲────┘ └───▲───┘ └────────▲─────────┘
     │          │              │
     └──────────┼──────────────┘
                │
     ┌──────────┴──────────┐
     │ worker (Celery 5.7) │   Network: internal_backend ONLY (non-root, no egress)
     │  - Pillow 13.0.0    │
     │  - pypdf 7.3.1      │
     │  - Isolated /tmp    │
     └─────────────────────┘
```

### 2.1 Core Architectural Boundaries

1. **V1 Scope Lock (Section 24.2):**
   - **Included in V1:**
     - Image Studio: upload, format conversion (`JPEG`, `PNG`, `WebP`), resize (dimensions or percentage), quality compression, **target-size compression** (e.g., <= 200 KB with honest unreachable reporting), photo/signature presets, transparency handling, safe metadata strip/preserve option, batch conversion, clipboard paste, before/after comparison slider, and verified **"Delete my files now"**.
     - PDF Studio (V1 subset): merge PDFs, split / extract selected pages, images-to-PDF.
   - **Deferred Post-V1:** User accounts/auth, persistent dashboard/history, Office documents (LibreOffice), Audio/Video (FFmpeg), PDF page rendering/rotate/reorder/optimize, OCR, AVIF/HEIC (pending codec & licence verification).

2. **Cheap API Validation vs. Isolated Worker Inspection (Section 24.4):**
   - The FastAPI API process **never** decodes images, parses PDFs, or inspects internal document structures.
   - API checks are strictly limited to: authenticated anonymous session, per-IP and per-session rate limits, operation-specific byte-size bounds (`20 MB` images, `50 MB` PDFs), sanitized filename metadata, and a strict file-signature/magic-byte header allowlist (`JPEG`, `PNG`, `WebP`, `PDF`).
   - Deep parsing, pixel-count limits, page-count limits, and transformation execute exclusively inside the isolated Celery worker inside per-attempt temporary directories.

3. **Anonymous Ownership & Authorization from First Upload (Section 24.3):**
   - First interaction issues a cryptographically random session token stored in a signed `HttpOnly` cookie (`SameSite=Lax`, `Secure` in production).
   - PostgreSQL `anonymous_sessions` stores only the SHA-256 hash of the token plus expiry/revocation timestamps.
   - Every `files` and `jobs` row references an owner (`OwnerRef` abstraction supporting anonymous sessions in v1 and user accounts later).
   - Every read, status, cancel, delete, preview, and download endpoint verifies session ownership. State-changing routes enforce strict `Origin` validation and CSRF protection.

4. **Storage & Cleanup Policy (Section 24.1 & 10.3):**
   - **SeaweedFS `4.57`** runs locally (`weed server` with Master, Volume, Filer, and S3 gateway on port `8333`) behind an S3 storage adapter interface (`StorageBackend`). MinIO is excluded completely.
   - All uploaded inputs and generated outputs reside in a private bucket (`fileforge-private`) under random server-generated UUID keys.
   - Default retention is `FILE_RETENTION_SECONDS=3600` (1 hour), enforced by an idempotent Celery Beat cleanup sweeper plus immediate verified deletion when the user triggers **"Delete my files now"**.

5. **Worker Reliability & Security Controls (Section 24.5, 24.6, 24.8):**
   - Celery configured with `task_acks_late=True`, `task_reject_on_worker_lost=True`, and `worker_prefetch_multiplier=1`.
   - Idempotent database state machine (`UPLOADING -> QUEUED -> VALIDATING -> PROCESSING -> FINALIZING -> COMPLETED | FAILED | CANCELLED | EXPIRED`) with unique per-attempt output keys so worker crash/redelivery cannot publish partial or duplicate results.
   - Worker container runs non-root, has no Docker socket mount, no host home mounts, CPU/memory/PID limits, and attaches only to `internal_backend` (`internal: true`, verified zero internet egress).

---

## 3. Dependency Stack (Verified 12 December 2026)

### Backend (`backend/pyproject.toml` + `backend/uv.lock`)
- Python `>=3.13,<3.14` (matches host `3.13.7` and Linux container `python:3.13-slim`)
- Web/Validation: `fastapi==0.168.0`, `uvicorn[standard]==0.56.0`, `pydantic==2.14.4`, `pydantic-settings==2.16.4`, `python-multipart==0.0.34`, `itsdangerous==2.2.0`, `slowapi==0.1.10`, `structlog==26.1.0`
- Persistence/Queue/Storage: `sqlalchemy==2.1.10`, `alembic==1.20.1`, `psycopg[binary]==3.3.10`, `celery[redis]==5.7.0`, `redis==8.2.0`, `boto3==1.44.23`
- V1 Processing: `pillow==13.0.0`, `pypdf==7.3.1`
- Tooling/Tests/Licences: `pytest==9.2.0`, `pytest-asyncio==1.5.0`, `httpx==0.29.0`, `ruff==0.17.7`, `mypy==2.4.1`, `pip-licenses==6.0.1`

### Frontend (`frontend/package.json` + `frontend/package-lock.json`)
- Node `>=24.0.0`, Next.js `16.5.1`, React `19.3.1`, React DOM `19.3.1`
- Styling/UI: Tailwind CSS `4.3.5`, `@tailwindcss/postcss` `4.3.5`, `lucide-react` `1.91.0`, `zod` `4.6.7`
- Types/Lint/Test/Licences: `typescript` `5.9.3` (bounded `<6.0.0` for `eslint-config-next`/`typescript-eslint` peer compatibility), `eslint` `9.39.5` (bounded `<10.0.0` for `eslint-plugin-react`), `eslint-config-next` `16.5.1`, `prettier` `3.10.2`, `openapi-typescript` `7.13.0`, `vitest` `5.1.2`, `@playwright/test` `1.66.0`, `license-checker-rseidelsohn` `5.0.1`

### Infrastructure Containers
- `postgres:17.12-alpine3.24`
- `redis:8.6.10-alpine` *(see [DECISIONS.md](./DECISIONS.md) ADR-009 & [docs/LICENCES.md](./docs/LICENCES.md) regarding Redis 8 tri-license vs Valkey `9.2.2-alpine3.25` BSD-3-Clause)*
- `chrislusf/seaweedfs:4.57`

---

## 4. Phased Delivery Roadmap (Section 24.12 Order)

| Phase | Milestone | Key Verification Gate |
| --- | --- | --- |
| **Phase 0** | Environment inspection, planning docs, lockfiles, CI, licence inventory | Clean git repo, valid lockfiles, CI lint/test/licence workflows pass |
| **Phase 1** | Docker Compose stack & internal worker network isolation | `docker compose config`, healthy services, frontend->API reachability, worker no-egress test |
| **Phase 2** | Backend foundation, Alembic schema, job state machine, owner abstraction, registry | Migrations on empty DB, `/health/live`, `/health/ready`, unit tests |
| **Phase 3** | Frontend shell, design system, upload dropzone + clipboard paste, job/result UI | Lint, `tsc --noEmit`, responsive & keyboard accessibility checks |
| **Phase 4** | Anonymous sessions, CSRF/Origin checks, SeaweedFS adapter, size/magic-byte validation, rate limits, cleanup sweeper | Valid/malformed/oversized upload tests, ownership auth tests, verified deletion |
| **Phase 5** | Celery worker sandbox, resource limits, idempotent retries, worker-kill recovery | Real queued job execution + forcible worker-kill test with zero corrupt/duplicate outputs |
| **Phase 6** | Image Studio (JPEG/PNG/WebP convert, resize, quality & target-size compression, presets, slider, batch) | Real fixture matrix tests, transparency, bomb protection, honest size reporting |
| **Phase 7** | V1 PDF Studio (merge, split/extract pages, images-to-PDF) | Page-count/order verification, encrypted/malformed PDF rejection tests |
| **Phase 11** | Security verification, hardening, dependency/licence audit, Playwright E2E | Full E2E image & PDF flows, auth/CSRF/rate-limit/cleanup tests, `docs/SECURITY.md` sign-off |
| **Phase 12** | Production deployment blueprint & backup/restore/rollback docs | Prod config separate from dev, human security & cost review (no unapproved deploy) |

---

## 5. Missing Prerequisites & Risks

1. **Docker Desktop Not Running:** Docker CLI `29.8.0` is installed, but the Linux engine daemon is stopped. User action required before Phase 1: start Docker Desktop and verify `docker info`.
2. **Low Current Free RAM (~4.56 GiB free):** Running Postgres, Redis, SeaweedFS, FastAPI, Celery, and Next.js simultaneously requires tight container `mem_limit` caps (e.g., Postgres 256M, Redis 128M, SeaweedFS 512M, API 512M, Worker 768M, Frontend 512M) and `CELERY_WORKER_CONCURRENCY=2`.
3. **Redis 8 vs. Valkey Licensing (Pre-Monetization Gate):** Redis 8 uses a tri-license (`RSALv2 / SSPLv1 / AGPLv3`). If commercial/hosted compliance prefers pure `BSD-3-Clause`, Valkey (`9.2.2-alpine3.25`) is a wire-compatible drop-in replacement for Celery and `redis-py`.
4. **`psycopg` LGPL-3.0-only:** Dynamic import in Python is standard, and notice compliance is tracked in `docs/LICENCES.md` before any distribution.
5. **SeaweedFS S3 Presigned Upload Policy Bounds:** Presigned PUT size/checksum enforcement in SeaweedFS `4.57` S3 gateway must be integration-tested in Phase 1/4 before relying on direct browser-to-SeaweedFS uploads; API-mediated bounded streaming upload serves as a safe fallback for <= 50 MB v1 files.
6. **ESLint 9 Upstream Support Window:** `eslint@9.39.5` is pinned because `eslint-config-next@16.5.1` (`eslint-plugin-react@7.37.0`) does not yet permit `eslint@10.x` in peer dependencies; upgrade once `eslint-config-next` updates.
