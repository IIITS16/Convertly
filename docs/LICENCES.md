# FileForge — Dependency, Engine & Codec Licence Inventory

> **Engineering Due-Diligence Notice:** This inventory fulfills the pre-monetization engineering checklist in `MASTER_PLAN.md` Sections 3.3 and 24.10. It is **not legal advice**; obtain qualified legal review of exact build flags, transitive packages, container base images, and deployment model before commercial distribution or paid launch.

**Last Verified:** 12 December 2026  
**Deployment Model (V1):** Hosted modular monolith web service (local MVP via Docker Compose); source code is not distributed directly to end users.

---

## 1. Infrastructure & Container Services

| Component | Version / Tag | Licence | Notes / Obligations | Commercial / Hosting Assessment |
| --- | --- | --- | --- | --- |
| PostgreSQL | `postgres:17.12-alpine3.24` | PostgreSQL License (permissive) | Retain copyright notice if redistributing | Permissive; compatible |
| SeaweedFS | `chrislusf/seaweedfs:4.57` | `Apache-2.0` | Notice/attribution if redistributing | Permissive; compatible |
| Valkey (Redis-compatible broker) | `valkey/valkey:9.2.2-alpine3.25` | `BSD-3-Clause` | Chosen over Redis 8 (`RSALv2`/`SSPLv1`/`AGPLv3`) per ADR-009 | Permissive; compatible |
| Python Runtime | `3.13.x` | `PSF-2.0` | Retain notice if redistributing | Permissive; compatible |
| Node.js Runtime | `24.x` | `MIT` | Retain notice if redistributing | Permissive; compatible |

---

## 2. Backend Python Dependencies (`backend/pyproject.toml`)

| Package | Pinned Version | Licence | Notes / Bundled Libraries |
| --- | --- | --- | --- |
| `fastapi` | `0.168.0` | `MIT` | Core API framework |
| `uvicorn[standard]` | `0.56.0` | `BSD-3-Clause` | ASGI server |
| `pydantic` | `2.14.4` | `MIT` | Validation & schemas |
| `pydantic-settings` | `2.16.4` | `MIT` | Env config |
| `sqlalchemy` | `2.1.10` | `MIT` | ORM / DB core |
| `alembic` | `1.20.1` | `MIT` | Schema migrations |
| `psycopg[binary]` | `3.3.10` | `LGPL-3.0-only` | Binary wheels bundle `libpq` (PostgreSQL License) and SSL/SASL libs. **Flagged:** track LGPL-3.0 dynamic linking/notice obligations if distributing container images |
| `celery[redis]` | `5.7.0` | `BSD-3-Clause` | Task queue (`kombu` BSD-3-Clause) |
| `redis` (Python client) | `8.2.0` | `MIT` | Python client library (separate from Redis server licence) |
| `boto3` | `1.44.23` | `Apache-2.0` | S3 adapter for SeaweedFS / S3 |
| `pillow` | `13.0.0` | `MIT-CMU` | Image decoding/encoding (`libjpeg-turbo`, `libpng`, `zlib`, `libwebp` permissive/BSD-style bundled codecs) |
| `pypdf` | `7.3.1` | `BSD-3-Clause` | Pure-Python PDF merge/split/extract |
| `python-multipart` | `0.0.34` | `Apache-2.0` | Multipart upload parsing |
| `itsdangerous` | `2.2.0` | `BSD-3-Clause` | Signed session tokens/cookies |
| `slowapi` | `0.1.10` | `MIT` | Rate limiting |
| `structlog` | `26.1.0` | `MIT OR Apache-2.0` | Structured logging |

### Dev / Test / Audit Tooling (Not Deployed in Prod Runtime)
`pytest` (`9.2.0`, `MIT`), `pytest-asyncio` (`1.5.0`, `Apache-2.0`), `httpx` (`0.29.0`, `BSD-3-Clause`), `ruff` (`0.17.7`, `MIT`), `mypy` (`2.4.1`, `MIT`), `pip-licenses` (`6.0.1`, `MIT`).

---

## 3. Frontend Node Dependencies (`frontend/package.json`)

| Package | Pinned Version | Licence | Scope |
| --- | --- | --- | --- |
| `next` | `16.5.1` | `MIT` | Runtime |
| `react` / `react-dom` | `19.3.1` | `MIT` | Runtime |
| `three` | `0.187.0` | `MIT` | Runtime (WebGL 3D engine) |
| `@react-three/fiber` | `9.8.2` | `MIT` | Runtime (React 19 Three.js renderer) |
| `@react-three/drei` | `10.7.9` | `MIT` | Runtime (Three.js camera/helpers) |
| `motion` | `15.0.2` | `MIT` | Runtime (chosen over GSAP proprietary licence) |
| `lucide-react` | `1.91.0` | `ISC` | Runtime |
| `zod` | `4.6.7` | `MIT` | Runtime |
| `tailwindcss` / `@tailwindcss/postcss` | `4.3.5` | `MIT` | Build / Dev |
| `typescript` | `5.9.3` | `Apache-2.0` | Build / Dev |
| `@types/three` | `0.187.0` | `MIT` | Build / Dev |
| `eslint` / `eslint-config-next` | `9.39.5` / `16.5.1` | `MIT` | Dev |
| `prettier` | `3.10.2` | `MIT` | Dev |
| `openapi-typescript` | `7.13.0` | `MIT` | Dev |
| `vitest` | `5.1.2` | `MIT` | Dev |
| `@playwright/test` | `1.66.0` | `Apache-2.0` | Dev |
| `license-checker-rseidelsohn` | `5.0.1` | `BSD-3-Clause` | Dev / CI |

### Notable Transitive Node Licences
- `caniuse-lite` (`1.0.30001832`, pulled transitively by `next` / browserslist data): `CC-BY-4.0` (permissive data licence; retain attribution in notices).
- `@img/sharp-win32-x64` / platform `@img/sharp-*` (`0.35.6`, pulled transitively by `next` for `next/image` optimization): `Apache-2.0 AND LGPL-3.0-or-later` (Sharp wrapper + prebuilt `libvips` binaries). Notice/source obligations apply if redistributing the Next.js server build; FileForge image processing in the backend uses `Pillow` (`MIT-CMU`), not `sharp`.

---

## 4. Explicitly Excluded / Deferred Engines & Codecs

| Candidate | Licence / Risk | V1 Status | Alternative / Policy |
| --- | --- | --- | --- |
| **PyMuPDF (`fitz`)** | `AGPL-3.0` (or commercial licence) | **Excluded** | Use `pypdf` (`BSD-3-Clause`) for v1 PDF ops |
| **Ghostscript** | `AGPL-3.0` (or commercial licence) | **Excluded** | Not included in v1 worker image |
| **`img2pdf`** | `LGPL-3.0` | **Excluded** | Use `Pillow` (`MIT-CMU`) + `pypdf` (`BSD-3-Clause`) for Images-to-PDF |
| **`libvips` / `pyvips`** | `LGPL-2.1-or-later` | **Deferred** | Use `Pillow` (`MIT-CMU`) in v1 |
| **`pypdfium2`** (`5.15.2`) | `Apache-2.0 OR BSD-3-Clause` + Chromium/PDFium `LicenseRef-PdfiumThirdParty.txt` notices | **Deferred (Post-V1)** | Primary candidate if PDF page rendering is enabled post-v1; must ship PDFium third-party notices if bundled |
| **FFmpeg / LibreOffice / AVIF / HEIC** | Build/codec-dependent (`LGPL`/`GPL`/patent considerations) | **Deferred (Post-V1)** | Requires explicit build-flag & codec inventory before activation |

---

## 5. Automated CI Licence Checks

- **Python:** `infrastructure/scripts/check_python_licences.py` runs `pip-licenses --format=json` in CI and fails if banned packages (`pymupdf`, `fitz`, `ghostscript`, `img2pdf`, `pyvips`) or unreviewed copyleft licences (`AGPL`, `GPL`, `SSPL`) appear.
- **Node:** `npm run licences:check` runs `license-checker-rseidelsohn` against production dependencies with an explicit permissive allowlist.
- Full transitive dependency manifests (`pip-licenses --format=markdown` and `license-checker-rseidelsohn`) should be regenerated and reviewed before every major release.
