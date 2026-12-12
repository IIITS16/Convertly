# FileForge — Operations Guide

> **Status:** Phase 0 Baseline. Service-specific SeaweedFS, PostgreSQL, Redis, Celery, backup/restore, and rollback runbooks will be completed across **Phase 1**, **Phase 5**, and **Phase 12**.

## Scope Covered in Later Phases
- **Phase 1:** Docker Compose startup/shutdown, SeaweedFS S3 bucket setup, health checks, worker no-egress verification command.
- **Phase 2:** Alembic migration runbook (`alembic upgrade head`) and fresh database bootstrap.
- **Phase 4/5:** Retention cleanup sweeper monitoring, failed-job triage, worker crash/orphan recovery inspection.
- **Phase 12:** Production TLS proxy, PostgreSQL backup & restore procedures, managed S3 setup, resource sizing, and rollback runbook.
