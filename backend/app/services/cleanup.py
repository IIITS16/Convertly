"""Verified deletion and idempotent retention cleanup services."""

from __future__ import annotations

import shutil
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

import structlog
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.entities import Job, JobOutput, StoredFile
from app.schemas.owner import OwnerRef
from app.schemas.uploads import DeleteVerificationResponse
from app.services.state_machine import TERMINAL_STATUSES, JobStatus, transition_job
from app.storage.base import StorageBackend

logger = structlog.get_logger(__name__)


def _delete_key_verified(storage: StorageBackend, key: str) -> tuple[bool, bool]:
    """Delete an object key and return (existed_or_attempted, verified_absent)."""
    try:
        verified = storage.delete_object(key)
        return True, verified
    except Exception as exc:
        logger.warning("storage_delete_failed", storage_key=key, exc_type=type(exc).__name__)
        return False, False


def delete_single_job_and_outputs(
    db: Session,
    storage: StorageBackend,
    job: Job,
) -> DeleteVerificationResponse:
    """Cancel an active job (if needed) and delete its output objects cleanly."""
    now = datetime.now(UTC)
    current_status = JobStatus(job.status)
    if current_status not in TERMINAL_STATUSES:
        event = transition_job(
            job,
            JobStatus.CANCELLED,
            message="Job cancelled and deleted by owner.",
        )
        db.add(event)

    removed_objects = 0
    all_verified = True
    deleted_outputs = 0

    for out in job.outputs:
        if out.deleted_at is None:
            attempted, verified = _delete_key_verified(storage, out.storage_key)
            if attempted and verified:
                removed_objects += 1
                out.deleted_at = now
                deleted_outputs += 1
            else:
                all_verified = False

    if job.deleted_at is None:
        job.deleted_at = now

    db.commit()
    return DeleteVerificationResponse(
        deleted_files=0,
        deleted_jobs=1,
        deleted_outputs=deleted_outputs,
        storage_objects_removed=removed_objects,
        verified=all_verified,
    )


def purge_owner_resources(
    db: Session,
    storage: StorageBackend,
    owner: OwnerRef,
) -> DeleteVerificationResponse:
    """Delete all files, jobs, and outputs belonging to owner and verify storage removal."""
    now = datetime.now(UTC)

    outputs = list(
        db.scalars(
            select(JobOutput)
            .join(Job, JobOutput.job_id == Job.id)
            .where(
                Job.owner_type == owner.owner_type,
                Job.owner_id == owner.owner_id,
                JobOutput.deleted_at.is_(None),
            )
        )
    )
    jobs = list(
        db.scalars(
            select(Job).where(
                Job.owner_type == owner.owner_type,
                Job.owner_id == owner.owner_id,
                Job.deleted_at.is_(None),
            )
        )
    )
    files = list(
        db.scalars(
            select(StoredFile).where(
                StoredFile.owner_type == owner.owner_type,
                StoredFile.owner_id == owner.owner_id,
                StoredFile.deleted_at.is_(None),
            )
        )
    )

    removed_objects = 0
    all_verified = True
    deleted_outputs = 0
    deleted_files = 0
    deleted_jobs = 0

    for out in outputs:
        attempted, verified = _delete_key_verified(storage, out.storage_key)
        if attempted and verified:
            removed_objects += 1
            out.deleted_at = now
            deleted_outputs += 1
        else:
            all_verified = False

    for file_row in files:
        attempted, verified = _delete_key_verified(storage, file_row.storage_key)
        if attempted and verified:
            removed_objects += 1
            file_row.deleted_at = now
            deleted_files += 1
        else:
            all_verified = False

    for job in jobs:
        if JobStatus(job.status) not in TERMINAL_STATUSES:
            event = transition_job(
                job,
                JobStatus.CANCELLED,
                message="Job cancelled via immediate session purge.",
            )
            db.add(event)
        job.deleted_at = now
        deleted_jobs += 1

    db.commit()
    return DeleteVerificationResponse(
        deleted_files=deleted_files,
        deleted_jobs=deleted_jobs,
        deleted_outputs=deleted_outputs,
        storage_objects_removed=removed_objects,
        verified=all_verified,
    )


def sweep_expired_resources(
    db: Session,
    storage: StorageBackend,
    settings: Settings,
    *,
    temp_root: Path | None = None,
) -> dict[str, int]:
    """Idempotently expire and purge storage objects and stale temp work directories."""
    now = datetime.now(UTC)
    expired_outputs = list(
        db.scalars(
            select(JobOutput).where(JobOutput.expires_at <= now, JobOutput.deleted_at.is_(None))
        )
    )
    expired_files = list(
        db.scalars(
            select(StoredFile).where(StoredFile.expires_at <= now, StoredFile.deleted_at.is_(None))
        )
    )
    expired_jobs = list(
        db.scalars(select(Job).where(Job.expires_at <= now, Job.deleted_at.is_(None)))
    )

    out_count = 0
    file_count = 0
    job_count = 0

    for out in expired_outputs:
        _, verified = _delete_key_verified(storage, out.storage_key)
        if verified:
            out.deleted_at = now
            out_count += 1

    for file_row in expired_files:
        _, verified = _delete_key_verified(storage, file_row.storage_key)
        if verified:
            file_row.deleted_at = now
            file_count += 1

    for job in expired_jobs:
        if JobStatus(job.status) in {
            JobStatus.UPLOADING,
            JobStatus.QUEUED,
            JobStatus.VALIDATING,
            JobStatus.COMPLETED,
            JobStatus.FAILED,
            JobStatus.CANCELLED,
        }:
            if JobStatus(job.status) != JobStatus.EXPIRED:
                event = transition_job(job, JobStatus.EXPIRED, message="Retention window expired.")
                db.add(event)
        job.deleted_at = now
        job_count += 1

    db.commit()

    stale_dirs_removed = 0
    work_base = temp_root or (Path(tempfile.gettempdir()) / "fileforge")
    if work_base.exists():
        cutoff = time.time() - max(settings.job_timeout_seconds * 2, 300)
        for child in work_base.iterdir():
            if child.is_dir() and child.name.startswith("job-"):
                try:
                    if child.stat().st_mtime < cutoff:
                        shutil.rmtree(child, ignore_errors=True)
                        stale_dirs_removed += 1
                except OSError:
                    continue

    return {
        "expired_outputs": out_count,
        "expired_files": file_count,
        "expired_jobs": job_count,
        "stale_temp_dirs": stale_dirs_removed,
    }


def collect_session_usage(db: Session, owner_id: UUID) -> tuple[int, int]:
    """Return (active_file_count, total_active_bytes) for an anonymous session."""
    rows = list(
        db.scalars(
            select(StoredFile).where(
                StoredFile.owner_type == "anonymous",
                StoredFile.owner_id == owner_id,
                StoredFile.deleted_at.is_(None),
            )
        )
    )
    return len(rows), sum(r.size_bytes for r in rows)
