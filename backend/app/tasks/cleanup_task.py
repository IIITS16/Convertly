"""Periodic retention sweeper and orphaned job recovery Celery task."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import structlog
from sqlalchemy import select

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import get_session_factory
from app.models.entities import Job
from app.services.cleanup import sweep_expired_resources
from app.services.state_machine import JobStatus, transition_job
from app.storage.s3 import get_storage_backend
from app.tasks.celery_app import celery_app

logger = structlog.get_logger(__name__)


def recover_orphaned_jobs(timeout_seconds: int) -> int:
    """Fail jobs stuck in active worker states longer than twice the timeout window."""
    db = get_session_factory()()
    cutoff = datetime.now(UTC) - timedelta(seconds=max(timeout_seconds * 2, 300))
    recovered = 0
    try:
        stale = list(
            db.scalars(
                select(Job).where(
                    Job.status.in_(
                        [
                            JobStatus.VALIDATING.value,
                            JobStatus.PROCESSING.value,
                            JobStatus.FINALIZING.value,
                        ]
                    ),
                    Job.started_at.is_not(None),
                    Job.started_at <= cutoff,
                    Job.deleted_at.is_(None),
                )
            )
        )
        for job in stale:
            db.add(
                transition_job(
                    job,
                    JobStatus.FAILED,
                    error_code="WORKER_TIMEOUT",
                    error_message="Job timed out or lost its worker and was safely closed.",
                )
            )
            recovered += 1
        db.commit()
        return recovered
    finally:
        db.close()


@celery_app.task(name="fileforge.maintenance.cleanup_expired")
def cleanup_expired_task() -> dict[str, int]:
    """Purge expired objects/records and mark orphaned stuck jobs."""
    configure_logging()
    settings = get_settings()
    storage = get_storage_backend()
    db = get_session_factory()()
    try:
        stats = sweep_expired_resources(db, storage, settings)
    finally:
        db.close()

    stats["recovered_orphans"] = recover_orphaned_jobs(settings.job_timeout_seconds)
    logger.info("cleanup_sweep_completed", **stats)
    return stats
