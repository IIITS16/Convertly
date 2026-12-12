# FileForge — Security Architecture & Verification Checklist

Verified through **Phase 11**. Core controls were implemented in Phases 1, 4, and 5 and verified with unit, Docker isolation, and Playwright E2E tests.

## Implemented & Verified V1 Controls

- [x] **Anonymous Session Ownership (`anonymous_sessions`)** — Cryptographically random token hashed with SHA-256 server-side (`backend/app/core/security.py`); signed `HttpOnly`, `SameSite=Lax`, `Secure`-in-production cookie; `OwnerRef` checked on every file, job, preview, download, and deletion endpoint.
- [x] **Origin & CSRF Protection** — Strict `TRUSTED_ORIGINS` `Origin`/`Referer` verification + double-submit `X-CSRF-Token` validation (`enforce_origin_and_csrf`) on cookie-authenticated `POST`/`DELETE` requests.
- [x] **Cheap API-Only Upload Checks** — `backend/app/services/upload_inspector.py` enforces streaming byte caps (`MAX_IMAGE_UPLOAD_BYTES=20MB`, `MAX_PDF_UPLOAD_BYTES=50MB`), extension/magic-byte signature matching, and filename sanitization without importing `PIL` or `pypdf` in the API layer.
- [x] **Private SeaweedFS Object Storage** — Objects stored under server-generated UUID paths (`quarantine/{owner_id}/{file_id}.{ext}`, `outputs/{owner_id}/{job_id}/attempt-{n}/{output_id}.{ext}`). SeaweedFS has no public port in `docker-compose.yml` and `-s3.autoCreateBucket=false`.
- [x] **Per-IP & Per-Session Rate Limits & Quotas** — Valkey-backed rate limits (`backend/app/core/rate_limit.py`) + active session storage quotas (`50` files / `250 MB` max).
- [x] **Two-Network Zero-Egress Worker Isolation** — `worker` and `beat` attach **only** to `internal_backend` (`internal: true`), run non-root (`workeruser`), mount read-only rootfs with `512m` `noexec,nosuid,nodev` `/tmp`, drop all Linux capabilities (`cap_drop: ALL`), cap PIDs (`64`), and fail external TCP egress (`[Errno 101] Network is unreachable`).
- [x] **Decompression Bomb, Page Limit & PDF Safety** — `MAX_IMAGE_PIXELS=40000000`, `MAX_PDF_PAGES=200`, strict execution timeouts (`JOB_TIMEOUT_SECONDS=120`), encrypted PDF rejection (no password bypass), and isolated per-attempt temp directory cleanup.
- [x] **Automatic Retention & Verified Immediate Purge** — Celery Beat runs `cleanup_expired_task` every 5 minutes (`FILE_RETENTION_SECONDS=3600`), and `DELETE /api/v1/session/files` deletes objects and confirms `head_object` absence (`verified: true`).
- [x] **Security Headers, Safe CORS, Redacted Logs, Prod Docs Disabled** — JSON logging redacts secrets and DSN passwords (`backend/app/core/logging.py`); API & Next.js attach `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`; `/docs` and `/redoc` disable automatically when `APP_ENV=production`.
- [x] **Automated Dependency Licence Gate** — CI verifies Python and Node dependency licences (`docs/LICENCES.md`).
- [x] **Production Dependency Vulnerability Audit** — `npm audit --omit=dev` reports **0** vulnerabilities across all production Next.js dependencies (full `npm audit` reports 14 dev-only transitive `minimatch`/`glob`/`tar` advisories inside `license-checker-rseidelsohn`, which is not bundled into runtime containers; run `uvx pip-audit` on `backend/uv.lock` prior to public releases).

## Remaining Pre-Public-Launch Considerations
1. **Malware Scanning:** Before opening FileForge to arbitrary public internet uploads, integrate a quarantine malware scanner (e.g., ClamAV inside an isolated scan step) per `MASTER_PLAN.md` Section 10.1.
2. **Reverse Proxy Rate Limiting & TLS:** Deploy behind Caddy/Nginx with HTTPS so `Secure` session cookies, HSTS, and edge connection limits are enforced.
3. **Trusted Proxy Headers:** If placed behind a CDN or reverse proxy, configure explicit trusted proxy IP extraction rather than trusting arbitrary `X-Forwarded-For` headers.
4. **Legal Sign-Off:** Complete formal review of `docs/LICENCES.md` (including `psycopg` `LGPL-3.0-only`, Next.js transitive `@img/sharp-*`, and `caniuse-lite`) prior to commercial launch.
