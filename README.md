# FileForge

A security-first web application for converting, compressing, optimizing, previewing, and managing supported files with honest output metrics, isolated workers, and automatic temporary-file cleanup.

> **Current Status:** Complete **V1 SaaS (Phases 0–7, 11, and 12 per [MASTER_PLAN.md Section 24](./MASTER_PLAN.md))** ready for local Docker execution and production deployment review.

---

## V1 Scope

Per [MASTER_PLAN.md Section 24](./MASTER_PLAN.md), v1 focuses on a tightly tested, reliable core:

- **Image Studio:** JPEG, PNG, and WebP conversion, resizing, quality compression, target-size KB compression (with honest unreachable reporting), photo/signature presets, transparency handling, metadata stripping/preservation, clipboard paste, batch processing, before/after comparison slider, and verified immediate file deletion.
- **PDF Studio (V1):** PDF merge (`pdf.merge`), PDF split / page-range extraction (`pdf.split`), and Images-to-PDF (`pdf.images_to_pdf`).
- **Privacy & Safety:** Signed anonymous session ownership (`HttpOnly`, `SameSite=Lax`, CSRF protection) from the first upload, private SeaweedFS S3 object storage, 1-hour configurable auto-cleanup (`FILE_RETENTION_SECONDS=3600`), two-network zero-egress worker isolation, and cheap API-only upload validation.

---

## Local Prerequisites

- **OS:** Windows 11 (Docker Desktop + WSL 2) or Linux / macOS
- **Docker & Docker Compose:** Docker `29.x+` / Compose `v5.x+` (**Docker Desktop must be running**)
- **Python:** `3.13` and [`uv`](https://docs.astral.sh/uv/) (`0.13+`) for local backend checks
- **Node.js:** `24.x` (`npm 11+`) for frontend checks and Playwright E2E tests
- **Git:** `2.x+`

---

## Quick Start (Local Docker Stack)

### 1. Configure Environment Secrets
Create a local `.env` from `.env.example` (already gitignored) and replace placeholder credentials with strong random values:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

### 2. Start Services & Apply Database Migrations

```powershell
docker compose up --build -d
docker compose exec -T backend alembic upgrade head
docker compose ps
```

Verify readiness (`200 OK` across PostgreSQL, Valkey, and SeaweedFS):

```powershell
Invoke-RestMethod http://localhost:8000/health/ready
```

### 3. Open the App

| Service | Local Address | Exposed Publicly? |
| --- | --- | --- |
| **Web App (Next.js)** | `http://localhost:3000` | Localhost only |
| **Backend API (FastAPI)** | `http://localhost:8000` | Localhost only |
| **API Docs (OpenAPI / Swagger)** | `http://localhost:8000/docs` | Localhost dev only (`APP_ENV=production` disables) |
| **SeaweedFS S3 (`seaweedfs:8333`)** | Internal Docker network only | Not exposed publicly |
| **PostgreSQL / Valkey** | Internal Docker network only | Not exposed publicly |

Stop cleanly without deleting volumes:

```powershell
docker compose down
```

> **Note on local data:** Avoid `docker compose down -v` unless you intentionally want to wipe PostgreSQL, Valkey, and SeaweedFS volumes.

---

## Repository Layout

```text
fileforge/
├── MASTER_PLAN.md            # Authoritative specification & Section 24 review amendments
├── IMPLEMENTATION_PLAN.md    # Architecture, verified stack, milestones, risks
├── DECISIONS.md              # Architecture Decision Records (ADRs)
├── TASKS.md                  # Phased implementation checklist
├── docker-compose.yml        # Local two-network development stack (7 services)
├── docker-compose.prod.yml   # Hardened production stack with Caddy TLS & host-free internals
├── .env.example              # Local env template
├── .env.prod.example         # Production env template (never commit real .env.prod)
├── .github/workflows/ci.yml  # CI checks (lint, typecheck, unit tests, licences, audit, compose)
├── backend/                  # FastAPI API, SQLAlchemy models, Alembic, storage & engines
├── workers/                  # Non-root read-only zero-egress Celery worker image
├── frontend/                 # Next.js + TypeScript + Tailwind CSS UI + Vitest + Playwright E2E
├── infrastructure/           # Caddyfile, SeaweedFS entrypoint, licence check script
└── docs/                     # LICENCES.md, API.md, SECURITY.md, OPERATIONS.md, SUPPORTED_FORMATS.md
```

---

## Verification Commands

```powershell
# Backend checks & unit/integration suite
cd backend
uv sync --locked
uv run ruff format --check .
uv run ruff check .
uv run mypy app tests
uv run pytest -v
uv run python ../infrastructure/scripts/check_python_licences.py

# Frontend checks, unit tests & production audit
cd ../frontend
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test
npm run licences:check
npm audit --omit=dev

# End-to-end Playwright suite (with local Docker stack running)
npm run test:e2e
```

For production deployment preparation, TLS reverse proxy (`Caddyfile`), database backup/restore, resource sizing, and rollback runbooks, see [docs/OPERATIONS.md](./docs/OPERATIONS.md) and [docs/SECURITY.md](./docs/SECURITY.md).
