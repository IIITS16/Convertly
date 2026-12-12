"""Job creation, batch submission, polling status, preview, download, and deletion APIs."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.rate_limit import client_ip_from_request, enforce_rate_limit
from app.core.security import enforce_origin_and_csrf, require_existing_owner
from app.db.session import get_db
from app.models.entities import Batch, Job, JobInput
from app.schemas.jobs import (
    BatchJobsResponse,
    CreateBatchJobsRequest,
    CreateJobRequest,
    JobResponse,
)
from app.schemas.owner import OwnerRef
from app.schemas.uploads import DeleteVerificationResponse
from app.services.cleanup import delete_single_job_and_outputs
from app.services.job_service import (
    create_batch_job_records,
    create_single_job_record,
    load_owned_files,
    serialize_job,
)
from app.services.ownership import require_ownership
from app.services.state_machine import JobStatus
from app.storage.s3 import S3StorageBackend, get_storage_backend
from app.tasks.jobs import process_job_task

router = APIRouter(tags=["jobs"])


def _load_job_full(db: Session, job_id: UUID) -> Job | None:
    return db.scalar(
        select(Job)
        .options(
            selectinload(Job.input_file),
            selectinload(Job.inputs).selectinload(JobInput.file),
            selectinload(Job.outputs),
        )
        .where(Job.id == job_id)
    )


def enqueue_job(job_id: UUID) -> None:
    """Dispatch job execution to Celery worker queue."""
    process_job_task.delay(str(job_id))


@router.post("/jobs", response_model=JobResponse, status_code=status.HTTP_201_CREATED)
def create_job_endpoint(
    request: Request,
    payload: CreateJobRequest,
    owner: Annotated[OwnerRef, Depends(require_existing_owner)],
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> JobResponse:
    """Create and enqueue an isolated conversion or PDF job."""
    enforce_origin_and_csrf(request, settings)

    enforce_rate_limit(
        scope="job_ip",
        identifier=client_ip_from_request(request),
        limit=settings.rate_limit_job_per_minute,
        window_seconds=60,
        settings=settings,
    )
    enforce_rate_limit(
        scope="job_session",
        identifier=str(owner.owner_id),
        limit=settings.rate_limit_job_per_minute,
        window_seconds=60,
        settings=settings,
    )

    input_files = load_owned_files(db, owner, payload.input_file_ids)
    job, created = create_single_job_record(
        db=db,
        owner=owner,
        operation=payload.operation,
        input_files=input_files,
        output_format=payload.output_format,
        raw_options=payload.options,
        settings=settings,
        idempotency_key=idempotency_key,
        batch_id=payload.batch_id,
    )
    if created:
        enqueue_job(job.id)
    return serialize_job(job)


@router.post("/jobs/batch", response_model=BatchJobsResponse, status_code=status.HTTP_201_CREATED)
def create_batch_jobs_endpoint(
    request: Request,
    payload: CreateBatchJobsRequest,
    owner: Annotated[OwnerRef, Depends(require_existing_owner)],
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> BatchJobsResponse:
    """Create and enqueue independent jobs grouped in a batch."""
    enforce_origin_and_csrf(request, settings)

    enforce_rate_limit(
        scope="job_ip",
        identifier=client_ip_from_request(request),
        limit=settings.rate_limit_job_per_minute,
        window_seconds=60,
        settings=settings,
    )
    enforce_rate_limit(
        scope="job_session",
        identifier=str(owner.owner_id),
        limit=settings.rate_limit_job_per_minute,
        window_seconds=60,
        settings=settings,
    )

    input_files = load_owned_files(db, owner, payload.input_file_ids)
    batch, jobs, new_ids = create_batch_job_records(
        db=db,
        owner=owner,
        operation=payload.operation,
        input_files=input_files,
        output_format=payload.output_format,
        raw_options=payload.options,
        settings=settings,
        idempotency_key=idempotency_key,
    )
    for jid in new_ids:
        enqueue_job(jid)
    return BatchJobsResponse(batch_id=batch.id, jobs=[serialize_job(j) for j in jobs])


@router.get("/batches/{batch_id}", response_model=BatchJobsResponse)
def get_batch_status(
    batch_id: UUID,
    owner: Annotated[OwnerRef, Depends(require_existing_owner)],
    db: Annotated[Session, Depends(get_db)],
) -> BatchJobsResponse:
    """Return status of all jobs inside an owned batch."""
    batch = require_ownership(db.get(Batch, batch_id), owner, "Batch")
    jobs = list(
        db.scalars(
            select(Job)
            .options(
                selectinload(Job.input_file),
                selectinload(Job.inputs).selectinload(JobInput.file),
                selectinload(Job.outputs),
            )
            .where(Job.batch_id == batch.id, Job.deleted_at.is_(None))
            .order_by(Job.created_at)
        )
    )
    return BatchJobsResponse(batch_id=batch.id, jobs=[serialize_job(j) for j in jobs])


@router.get("/jobs/{job_id}", response_model=JobResponse)
def get_job_status(
    job_id: UUID,
    owner: Annotated[OwnerRef, Depends(require_existing_owner)],
    db: Annotated[Session, Depends(get_db)],
) -> JobResponse:
    """Return live job status, stage, and completed metadata strictly for its owner."""
    job = require_ownership(_load_job_full(db, job_id), owner, "Job")
    if job.deleted_at is not None:
        raise AppError(
            status_code=status.HTTP_410_GONE,
            error_code="JOB_DELETED",
            message="This job has been deleted.",
        )
    return serialize_job(job)


def _get_downloadable_output(job: Job) -> tuple[str, str, str]:
    if job.deleted_at is not None or job.expires_at <= datetime.now(UTC):
        raise AppError(
            status_code=status.HTTP_410_GONE,
            error_code="JOB_EXPIRED",
            message="This job output has been deleted or expired.",
        )
    if JobStatus(job.status) != JobStatus.COMPLETED:
        raise AppError(
            status_code=status.HTTP_409_CONFLICT,
            error_code="OUTPUT_NOT_READY",
            message="Job output is not completed yet.",
        )
    active = [o for o in job.outputs if o.deleted_at is None]
    if not active:
        raise AppError(
            status_code=status.HTTP_410_GONE,
            error_code="OUTPUT_MISSING",
            message="Job output is no longer available.",
        )
    out = active[0]
    return out.storage_key, out.filename, out.mime_type


@router.get("/jobs/{job_id}/preview")
def preview_job_output(
    job_id: UUID,
    owner: Annotated[OwnerRef, Depends(require_existing_owner)],
    db: Annotated[Session, Depends(get_db)],
    storage: Annotated[S3StorageBackend, Depends(get_storage_backend)],
) -> StreamingResponse:
    """Stream safe inline preview for completed image outputs strictly to owner."""
    job = require_ownership(_load_job_full(db, job_id), owner, "Job")
    key, _filename, mime_type = _get_downloadable_output(job)
    if mime_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="PREVIEW_UNSUPPORTED",
            message="Inline preview is only supported for JPEG, PNG, and WebP outputs.",
        )
    return StreamingResponse(
        storage.iter_object_chunks(key),
        media_type=mime_type,
        headers={
            "Content-Disposition": "inline",
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/jobs/{job_id}/download")
def download_job_output(
    job_id: UUID,
    owner: Annotated[OwnerRef, Depends(require_existing_owner)],
    db: Annotated[Session, Depends(get_db)],
    storage: Annotated[S3StorageBackend, Depends(get_storage_backend)],
) -> StreamingResponse:
    """Stream completed output artifact as an attachment strictly to its owner."""
    job = require_ownership(_load_job_full(db, job_id), owner, "Job")
    key, filename, mime_type = _get_downloadable_output(job)
    safe_name = filename.replace('"', "").replace("\r", "").replace("\n", "")
    return StreamingResponse(
        storage.iter_object_chunks(key),
        media_type=mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/jobs/{job_id}", response_model=DeleteVerificationResponse)
def delete_job_endpoint(
    request: Request,
    job_id: UUID,
    owner: Annotated[OwnerRef, Depends(require_existing_owner)],
    db: Annotated[Session, Depends(get_db)],
    storage: Annotated[S3StorageBackend, Depends(get_storage_backend)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> DeleteVerificationResponse:
    """Cancel an active job or delete a completed job and its output objects."""
    enforce_origin_and_csrf(request, settings)
    job = require_ownership(_load_job_full(db, job_id), owner, "Job")
    return delete_single_job_and_outputs(db, storage, job)
