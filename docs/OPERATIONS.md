# FileForge — Operations & Production Runbook

> **Status:** Updated through **Phase 12 (Deployment Preparation)**. No public deployment should be executed without explicit operator review and credential provisioning.

---

## 1. Local Docker Infrastructure & Network Topology

FileForge runs across two isolated Docker Compose networks (`docker-compose.yml`):

1. **`app_ingress`** (`driver: bridge`): connects `frontend` (`127.0.0.1:3000`) and `backend` (`127.0.0.1:8000`) in local development (and `caddy` -> `frontend` / `backend` in production).
2. **`internal_backend`** (`driver: bridge`, `internal: true`): connects `postgres`, `valkey`, `seaweedfs`, `backend`, `worker`, and `beat` with **no default internet gateway**.
   - `frontend` cannot resolve or reach `postgres`, `valkey`, or `seaweedfs`.
   - `worker` and `beat` attach **only** to `internal_backend`, run as non-root `workeruser` (`uid 10002`), mount a read-only root filesystem with bounded `noexec,nosuid,nodev` `/tmp` tmpfs mounts (`512m` worker / `64m` beat), drop all Linux capabilities (`cap_drop: ALL`), cap PIDs (`64` worker / `32` beat), and have zero outbound internet access.

---

## 2. SeaweedFS Storage (`chrislusf/seaweedfs:4.57`) & Managed S3 Notes

- **Self-hosted private S3 (default single-node):** `infrastructure/docker/seaweedfs-entrypoint.sh` generates `/tmp/s3.json` from `${S3_ACCESS_KEY}` and `${S3_SECRET_KEY}` (never stored in Git) and starts `weed server -dir=/data -ip=seaweedfs -master -volume -filer -s3 -s3.port=8333 -s3.autoCreateBucket=false`.
  - Master health endpoint: `http://127.0.0.1:9333/cluster/status`
  - Internal S3 endpoint: `http://seaweedfs:8333`
  - The backend storage adapter creates/verifies private bucket `${S3_BUCKET}` on startup.
- **Managed S3 (AWS S3 / Cloudflare R2 / Backblaze B2) in production:**
  - Replace `S3_ENDPOINT_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, and `S3_BUCKET` with private IAM-scoped credentials in `.env.prod`.
  - Enable bucket Block Public Access, server-side encryption (SSE-S3/KMS), and a defensive 24-hour bucket lifecycle expiration rule as a backstop behind FileForge's 1-hour Celery Beat deletion sweep.
  - Because `worker` attaches only to `internal_backend` (`internal: true`), multi-node managed S3 deployments **must** route S3 traffic through a private VPC Gateway Endpoint or an S3-only allowlisted egress proxy — never grant unrestricted internet egress to `worker`.

---

## 3. Common Local Commands (Windows PowerShell)

```powershell
# Start / rebuild local stack
docker compose up --build -d

# Apply database migrations (required on first start or after schema changes)
docker compose exec -T backend alembic upgrade head

# Check service status & health
docker compose ps

# Follow logs (or inspect a single service)
docker compose logs -f
docker compose logs -f worker

# Stop without deleting persistent volumes
docker compose down

# Verify worker network isolation (must raise Network is unreachable)
docker compose exec -T worker python -c "import socket; socket.create_connection(('1.1.1.1', 443), timeout=2)"
```

---

## 4. Production Deployment Preparation (`docker-compose.prod.yml` + Caddy)

### Architecture Differences vs Local Development

- `infrastructure/docker/Caddyfile` serves TLS automatically on ports `80` and `443` with HSTS (`max-age=31536000; includeSubDomains`), `-Server`, `60MB` request body cap, `/api/*` + `/health/*` routed to `backend:8000`, and `/*` routed to `frontend:3000`.
- `postgres`, `valkey`, `seaweedfs`, `backend`, `frontend`, `worker`, and `beat` expose **no host ports**; only `caddy` binds ports `80`/`443`.
- `backend` forces `APP_ENV=production` (disables `/docs` and `/redoc`, marks session cookies `Secure`), runs multiple `--workers` (`API_WORKERS=2`), and honors `X-Forwarded-*` headers only from private Docker subnets (`172.16.0.0/12,10.0.0.0/8,192.168.0.0/16,127.0.0.1`).
- `valkey` requires `${VALKEY_PASSWORD}` authentication.

### Provisioning `.env.prod` (Never Commit)

1. Copy `.env.prod.example` to `.env.prod` on the target server with `chmod 600 .env.prod`.
2. Generate distinct high-entropy secrets for `APP_SECRET_KEY`, `POSTGRES_PASSWORD`, `VALKEY_PASSWORD`, `S3_ACCESS_KEY`, and `S3_SECRET_KEY`:
   ```bash
   python3 -c "import secrets; print(secrets.token_urlsafe(48))"
   ```
3. Point DNS `A`/`AAAA` records for `${FILEFORGE_DOMAIN}` at the host and set `CORS_ALLOWED_ORIGINS`, `TRUSTED_ORIGINS`, and `NEXT_PUBLIC_API_BASE_URL` to `https://${FILEFORGE_DOMAIN}`.

### Pre-Launch Commands (Linux Host)

```bash
# 1. Validate rendered configuration
docker compose -f docker-compose.prod.yml --env-file .env.prod config --quiet

# 2. Build application images
docker compose -f docker-compose.prod.yml --env-file .env.prod build

# 3. Start datastores and apply migrations cleanly before opening ingress
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d postgres valkey seaweedfs
docker compose -f docker-compose.prod.yml --env-file .env.prod run --rm backend alembic upgrade head

# 4. Start full production topology and verify readiness
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
curl -fsS https://files.example.com/health/ready
```

---

## 5. Secrets Management & Rotation Plan

- Never store `.env` or `.env.prod` in Git (`.gitignore` excludes `.env` and `.env.*` while preserving templates).
- Prefer injecting runtime secrets via your cloud secret manager (AWS Secrets Manager / GCP Secret Manager / Vault) or encrypted host files owned by `root` (`0600`).
- **Rotation:**
  - `APP_SECRET_KEY`: rotating invalidates active HMAC session cookies (anonymous users re-issue sessions automatically on next request).
  - `POSTGRES_PASSWORD` / `VALKEY_PASSWORD` / `S3_SECRET_KEY`: update target store credential first or rotate dual-keys on managed S3, then roll `backend`, `worker`, `beat`.

---

## 6. PostgreSQL Backup & Restore Runbook

Temporary uploaded/output objects expire automatically after `FILE_RETENTION_SECONDS` (`3600s`), whereas PostgreSQL metadata (`batches`, `jobs`, `job_events` audit trail, operational state) should be backed up daily in production.

### Automated Daily Dump

```bash
BACKUP_DIR=/var/backups/fileforge
mkdir -p "$BACKUP_DIR"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)

docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-acl \
  > "$BACKUP_DIR/fileforge_${STAMP}.dump"
```

- Encrypt dumps at rest (e.g., `age` or KMS-encrypted S3 backup bucket) and prune dumps older than the retention window (e.g., 14–30 days).

### Restore Verification Drill

```bash
# Stop API/worker writers first so state remains consistent
docker compose -f docker-compose.prod.yml --env-file .env.prod stop backend worker beat

# Restore into target database
cat /var/backups/fileforge/fileforge_20261212T000000Z.dump | \
  docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T postgres \
  pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --no-acl

# Ensure schema is at HEAD and restart services
docker compose -f docker-compose.prod.yml --env-file .env.prod run --rm backend alembic upgrade head
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d backend worker beat
```

---

## 7. Monitoring, Alerting & Resource Sizing

### Health Probes & Logs

- **Liveness:** `GET /health/live` -> `{"status": "live"}`
- **Readiness:** `GET /health/ready` -> verifies `postgres`, `valkey`, and `seaweedfs` connectivity (`503` if degraded).
- **Worker liveness:** `celery -A app.tasks.celery_app inspect ping`
- **Log inspection:** All backend/worker logs emit structured JSON with secrets and DSN passwords scrubbed (`backend/app/core/logging.py`), while Caddy emits JSON access logs to stdout. Ship container stdout to Grafana Loki / CloudWatch / Datadog.

### Alert Thresholds

| Metric / Signal | Suggested Alert Condition | First Response |
|---|---|---|
| `GET /health/ready` non-200 | > 2 consecutive probes (60s) | Check `postgres`, `valkey`, `seaweedfs` container logs & disk usage |
| Queue depth (`ff` / Celery list) | > 50 queued jobs for > 3 min | Check `worker` health/OOM kills; scale `--concurrency` or replicas |
| Oldest `QUEUED` job age | > `JOB_TIMEOUT_SECONDS` (120s) | Inspect `worker` logs and `beat` orphan recovery logs |
| Error rate (`5xx` or `PROCESSING_FAILED`) | Sustained spike > 5% | Inspect structured error codes and recent deploy commit |
| Host disk / SeaweedFS volume | > 80% used | Verify Beat `cleanup_expired_task` is running and inspect orphaned S3 prefixes |

### Initial Resource Sizing (Single-Node MVP)

| Service | Production Compose Allocation | Notes |
|---|---|---|
| `caddy` | `128 MiB` RAM | TLS termination & HTTP reverse proxy |
| `frontend` | `512 MiB` RAM | Next.js standalone SSR server |
| `backend` | `768 MiB` RAM (`2` Uvicorn workers) | Streams uploads and polls DB/Valkey |
| `worker` | `1024 MiB` RAM, `2.0 vCPU`, `512m` `/tmp` | Scale horizontally for high concurrent image/PDF traffic |
| `beat` | `192 MiB` RAM, `0.5 vCPU` | Must stay **singleton (1 replica)** |
| `postgres` | `512 MiB` RAM | Metadata & job event log |
| `valkey` | `256 MiB` RAM | Celery broker, results, and rate-limit buckets |
| `seaweedfs` | `1024 MiB` RAM | Ephemeral uploaded & output object store |

**Recommended host minimum:** `4 vCPU`, `8 GiB RAM`, `40+ GiB SSD` (NVMe recommended for `/data` and `/tmp`).

---

## 8. Rollback Procedure

1. Identify last healthy release commit/tag (e.g., `git log --oneline -n 5`) and inspect whether the failing release included an Alembic schema migration.
2. Stop incoming API/worker traffic (`backend`, `worker`, `beat`) cleanly if rolling back a schema migration:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod stop backend worker beat
   ```
3. If a migration must be reversed, prefer restoring the pre-deploy `pg_dump` backup or running targeted `alembic downgrade <target_rev>` before switching application code.
4. Check out the previous known-good revision, rebuild/pull the prior images, and bring the stack back up:
   ```bash
   git checkout <previous-good-tag-or-sha>
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
   ```
5. Verify `/health/ready`, run a smoke upload/convert/delete check, and confirm Celery Beat `cleanup_expired_task` is active.
