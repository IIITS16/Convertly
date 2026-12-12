"""Strict backend state machine for FileForge job lifecycle."""

from __future__ import annotations

from datetime import UTC, datetime
from enum import StrEnum

from app.core.errors import InvalidStateTransitionError
from app.models.entities import Job, JobEvent


class JobStatus(StrEnum):
    """Canonical FileForge job lifecycle states."""

    UPLOADING = "UPLOADING"
    QUEUED = "QUEUED"
    VALIDATING = "VALIDATING"
    PROCESSING = "PROCESSING"
    FINALIZING = "FINALIZING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


TERMINAL_STATUSES: frozenset[JobStatus] = frozenset(
    {
        JobStatus.COMPLETED,
        JobStatus.FAILED,
        JobStatus.CANCELLED,
        JobStatus.EXPIRED,
    }
)

ALLOWED_TRANSITIONS: dict[JobStatus, frozenset[JobStatus]] = {
    JobStatus.UPLOADING: frozenset(
        {JobStatus.QUEUED, JobStatus.CANCELLED, JobStatus.FAILED, JobStatus.EXPIRED}
    ),
    JobStatus.QUEUED: frozenset(
        {JobStatus.VALIDATING, JobStatus.CANCELLED, JobStatus.FAILED, JobStatus.EXPIRED}
    ),
    JobStatus.VALIDATING: frozenset(
        {JobStatus.PROCESSING, JobStatus.FAILED, JobStatus.CANCELLED, JobStatus.EXPIRED}
    ),
    JobStatus.PROCESSING: frozenset(
        {
            JobStatus.FINALIZING,
            JobStatus.FAILED,
            JobStatus.CANCELLED,
            JobStatus.QUEUED,  # Safe worker-loss redelivery before finalization
        }
    ),
    JobStatus.FINALIZING: frozenset({JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.EXPIRED}),
    JobStatus.COMPLETED: frozenset({JobStatus.EXPIRED}),
    JobStatus.FAILED: frozenset({JobStatus.EXPIRED}),
    JobStatus.CANCELLED: frozenset({JobStatus.EXPIRED}),
    JobStatus.EXPIRED: frozenset(),
}

STAGE_LABELS: dict[JobStatus, str] = {
    JobStatus.UPLOADING: "Uploading",
    JobStatus.QUEUED: "Queued",
    JobStatus.VALIDATING: "Validating",
    JobStatus.PROCESSING: "Converting",
    JobStatus.FINALIZING: "Finalizing",
    JobStatus.COMPLETED: "Completed",
    JobStatus.FAILED: "Failed",
    JobStatus.CANCELLED: "Cancelled",
    JobStatus.EXPIRED: "Expired",
}


def can_transition(current: JobStatus | str, target: JobStatus | str) -> bool:
    """Return True if transitioning from current to target is permitted."""
    cur = JobStatus(current)
    tgt = JobStatus(target)
    return tgt in ALLOWED_TRANSITIONS[cur]


def transition_job(
    job: Job,
    target: JobStatus,
    *,
    stage: str | None = None,
    message: str | None = None,
    error_code: str | None = None,
    error_message: str | None = None,
) -> JobEvent:
    """Validate and apply a job status transition, returning an audit JobEvent."""
    current = JobStatus(job.status)
    if not can_transition(current, target):
        raise InvalidStateTransitionError(current.value, target.value)

    now = datetime.now(UTC)
    next_stage = stage or STAGE_LABELS[target]
    job.status = target.value
    job.progress_stage = next_stage

    if target == JobStatus.VALIDATING and job.started_at is None:
        job.started_at = now
    if target in {JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED}:
        job.completed_at = now
    if error_code is not None:
        job.error_code = error_code
    if error_message is not None:
        job.error_message = error_message

    event = JobEvent(
        job_id=job.id,
        event_type=f"status.{target.value.lower()}",
        stage=next_stage,
        message=message or f"Job entered stage {next_stage}.",
    )
    return event
