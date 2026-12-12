# FileForge

A security-first web application for converting, compressing, optimizing, previewing, and managing supported files with honest output metrics, isolated workers, and automatic temporary-file cleanup.

> **Current Status:** Phase 0 (Environment, Planning, Lockfiles, CI & Licence Inventory) complete. Infrastructure (`docker-compose.yml`) and application features are implemented phase by phase per [MASTER_PLAN.md](./MASTER_PLAN.md) and [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

---

## V1 Scope

Per [MASTER_PLAN.md Section 24](./MASTER_PLAN.md), v1 focuses on a tightly tested, reliable core:

- **Image Studio:** JPEG, PNG, and WebP conversion, resizing, quality compression, target-size compression, photo/signature presets, transparency handling, metadata stripping/preservation, clipboard paste, batch processing, before/after comparison slider, and verified immediate file deletion.
- **PDF Studio (V1):** PDF merge, PDF split / page extraction, and Images-to-PDF.
- **Privacy & Safety:** Signed anonymous session ownership from the first upload, private SeaweedFS object storage, 1-hour configurable retention (`FILE_RETENTION_SECONDS=3600`), isolated worker containers with zero outbound network access, and cheap API-only upload validation.

---

## Local Prerequisites

- **OS:** Windows 11 (Docker Desktop + WSL 2) or Linux / macOS
- **Docker & Docker Compose:** Docker `29.x+` / Compose `v5.x+` (**Docker Desktop must be running** before Phase 1+)
- **Python:** `3.13` and [`uv`](https://docs.astral.sh/uv/) (`0.13+`) for backend lockfile/testing workflows
- **Node.js:** `24.x` (`npm 11+`) for frontend lint, typecheck, and tests
- **Git:** `2.x+`

---

## Repository Layout

```text
fileforge/
├── MASTER_PLAN.md            # Authoritative specification & Section 24 review amendments
├── IMPLEMENTATION_PLAN.md    # Architecture, verified stack, milestones, risks
├── DECISIONS.md              # Architecture Decision Records (ADRs)
├── TASKS.md                  # Phased implementation checklist
├── .env.example              # Safe template for environment variables
├── .github/workflows/ci.yml  # CI checks (lint, typecheck, unit tests, licence & compose checks)
├── backend/                  # FastAPI API, DB models, Alembic, storage & processing engines
├── workers/                  # Isolated Celery worker container setup
├── frontend/                 # Next.js + TypeScript + Tailwind CSS UI
├── infrastructure/           # Docker, helper scripts, monitoring configs
└── docs/                     # LICENCES.md, API.md, SECURITY.md, OPERATIONS.md, SUPPORTED_FORMATS.md
```

---

## Planned Local Workflow (Activated in Phase 1)

Once Phase 1 (`docker-compose.yml`) is implemented and Docker Desktop is running:

### Windows PowerShell

```powershell
Copy-Item .env.example .env
# Edit .env and replace placeholder credentials before starting
docker compose up --build -d
docker compose ps
docker compose logs -f
docker compose down
```

### Linux / macOS (Bash)

```bash
cp .env.example .env
# Edit .env and replace placeholder credentials before starting
docker compose up --build -d
docker compose ps
docker compose logs -f
docker compose down
```

> **Note on local data:** Avoid `docker compose down -v` unless you intentionally want to delete local PostgreSQL and SeaweedFS development volumes.

### Planned Local Service URLs (Phase 1+)

| Service | Planned Local Address | Exposed Publicly? |
| --- | --- | --- |
| Frontend (Next.js) | `http://localhost:3000` | Localhost only |
| Backend API (FastAPI) | `http://localhost:8000` | Localhost only |
| API Docs (OpenAPI / Swagger) | `http://localhost:8000/docs` | Localhost dev only |
| SeaweedFS S3 / Admin | Internal Docker network (`seaweedfs:8333`) | Not exposed publicly by default |
| PostgreSQL / Redis | Internal Docker network only | Not exposed publicly |

---

## Phase 0 Developer Commands

Before Phase 1 containers exist, backend and frontend tooling checks run from `backend/` and `frontend/`:

```powershell
# Backend (using uv)
cd backend
uv sync --locked
uv run ruff format --check .
uv run ruff check .
uv run mypy app tests
uv run pytest

# Frontend (using npm)
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
```
