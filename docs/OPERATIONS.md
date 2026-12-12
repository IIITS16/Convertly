# FileForge — Operations Guide

> **Status:** Updated through Phase 1 (Local Docker Infrastructure & Network Isolation). Backup/restore, production TLS, and rollback runbooks are completed in **Phase 12**.

## 1. Local Docker Infrastructure & Network Topology

FileForge runs across two isolated Docker Compose networks (`docker-compose.yml`):

1. **`app_ingress`** (`driver: bridge`): connects `frontend` (`127.0.0.1:3000`) and `backend` (`127.0.0.1:8000`).
2. **`internal_backend`** (`driver: bridge`, `internal: true`): connects `postgres`, `valkey`, `seaweedfs`, `backend`, and `worker` with **no default internet gateway**.
   - `frontend` cannot resolve or reach `postgres`, `valkey`, or `seaweedfs`.
   - `worker` attaches **only** to `internal_backend`, runs as non-root `workeruser` (`uid 10002`), mounts a read-only root filesystem with a `512m` `noexec,nosuid,nodev` tmpfs at `/tmp`, drops all capabilities, caps PIDs at `64`, and has zero outbound internet access.

## 2. SeaweedFS Local Setup (`chrislusf/seaweedfs:4.57`)

- Entrypoint wrapper: `infrastructure/docker/seaweedfs-entrypoint.sh` dynamically writes `/tmp/s3.json` from `${S3_ACCESS_KEY}` and `${S3_SECRET_KEY}` (never stored in Git) and starts `weed server -dir=/data -ip=seaweedfs -master -volume -filer -s3 -s3.port=8333 -s3.autoCreateBucket=false`.
- Master health endpoint: `http://127.0.0.1:9333/cluster/status` (internal container healthcheck).
- S3 gateway endpoint inside `internal_backend`: `http://seaweedfs:8333`.
- Private bucket `${S3_BUCKET}` (`fileforge-private`) is created/verified on startup by the backend storage adapter.

## 3. Common Commands (Windows PowerShell)

```powershell
# Start / rebuild local stack
docker compose up --build -d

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
