# FileForge — Security Architecture & Verification Checklist

> **Status:** Phase 0 Baseline. Core controls are implemented directly in **Phases 4 and 5** (not postponed) and verified/hardened in **Phase 11**.

## Mandatory V1 Controls (Master Plan Section 10 & Section 24)

- [ ] Anonymous session ownership (`anonymous_sessions`) using signed `HttpOnly` cookie and SHA-256 server-side token hashing (Phase 4)
- [ ] Strict `Origin` validation and CSRF protection on cookie-authenticated state-changing endpoints (Phase 4)
- [ ] Authorization check on every read, status, cancel, delete, preview, and download request (Phase 4/5)
- [ ] API cheap checks only: operation-specific byte-size caps + magic-byte header allowlist; no image decoding or PDF parsing in API (Phase 4)
- [ ] Server-generated UUID storage keys in private SeaweedFS bucket; user filenames escaped and never used in paths (Phase 4)
- [ ] Per-IP and per-session rate limiting and quotas (Phase 4)
- [ ] Worker Docker network isolation (`internal: true` network, verified zero internet egress) (Phase 1)
- [ ] Non-root worker container, no Docker socket, no host home mounts, sanitized child-process env, temp dir isolation (Phase 1/5)
- [ ] Decompression-bomb pixel caps (`MAX_IMAGE_PIXELS`), PDF page caps (`MAX_PDF_PAGES`), and strict execution timeouts (`JOB_TIMEOUT_SECONDS`) (Phase 5/6/7)
- [ ] Configurable retention sweeper (`FILE_RETENTION_SECONDS=3600`) and verified "Delete my files now" workflow (Phase 4)
- [ ] Log redaction, security headers, safe CORS policy, and safe public error codes without stack traces (Phase 2/11)
