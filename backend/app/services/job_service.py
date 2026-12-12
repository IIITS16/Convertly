"""Job creation, idempotency, serialization, and safe worker execution helpers."""

from __future__ import annotations

import hashlib
import tempfile
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import structlog
from fastapi import status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.config import Settings
from app.core.errors import AppError
from app.models.entities import Batch, Job, JobEvent, JobInput, JobOutput, StoredFile
from app.processing.base import EngineInputFile, ProcessingEngine
from app.processing.options import validate_operation_options
from app.processing.registry import get_operation_spec, is_conversion_supported
from app.schemas.jobs import JobOutputResponse, JobResponse
from app.schemas.owner import OwnerRef
from app.services.ownership import require_ownership
from app.services.state_machine import TERMINAL_STATUSES, JobStatus, transition_job
from app.storage.base import StorageBackend

logger = structlog.get_logger(__name__)

MAX_PROCESSING_ATTEMPTS = 2


class ProcessingValidationError(Exception):
    """Safe domain failure raised by a processing engine for invalid/encrypted/oversized input."""

    def __init__(self, error_code: str, safe_message: str) -> None:
        super().__init__(safe_message)
        self.error_code = error_code
        self.safe_message = safe_message


def serialize_job(job: Job) -> JobResponse:
    """Convert ORM Job (with input_file, inputs, outputs loaded) to JobResponse."""
    input_rows = [ji.file for ji in job.inputs] if job.inputs else [job.input_file]
    total_in = sum(f.size_bytes for f in input_rows if f is not None)
    primary = job.input_file

    active_outputs = [o for o in job.outputs if o.deleted_at is None]
    out_items = [
        JobOutputResponse(
            id=o.id,
            filename=o.filename,
            mime_type=o.mime_type,
            size_bytes=o.size_bytes,
            checksum_sha256=o.checksum_sha256,
            metadata=o.metadata_json,
            created_at=o.created_at,
            expires_at=o.expires_at,
        )
        for o in active_outputs
    ]

    return JobResponse(
        id=job.id,
        batch_id=job.batch_id,
        input_file_id=job.input_file_id,
        operation=job.operation,
        input_format=job.input_format,
        output_format=job.output_format,
        status=job.status,
        progress_stage=job.progress_stage,
        progress_percent=job.progress_percent,
        error_code=job.error_code,
        error_message=job.error_message,
        processing_duration_ms=job.processing_duration_ms,
        input_filename=primary.original_filename if primary else "upload",
        input_size_bytes=primary.size_bytes if primary else 0,
        input_total_size_bytes=total_in,
        options=job.options_json,
        outputs=out_items,
        created_at=job.created_at,
        started_at=job.started_at,
        completed_at=job.completed_at,
        expires_at=job.expires_at,
    )


def load_owned_files(
    db: Session,
    owner: OwnerRef,
    file_ids: list[UUID],
) -> list[StoredFile]:
    """Fetch and authorize all input file IDs in requested order."""
    now = datetime.now(UTC)
    resolved: list[StoredFile] = []
    for fid in file_ids:
        row = require_ownership(db.get(StoredFile, fid), owner, "File")
        if row.deleted_at is not None or row.expires_at <= now:
            raise AppError(
                status_code=status.HTTP_410_GONE,
                error_code="FILE_EXPIRED",
                message="One of the uploaded files has been deleted or expired.",
            )
        resolved.append(row)
    return resolved


def find_existing_idempotent_job(
    db: Session, owner: OwnerRef, idempotency_key: str | None
) -> Job | None:
    """Look up an existing job matching (owner, idempotency_key)."""
    if not idempotency_key:
        return None
    return db.scalar(
        select(Job)
        .options(
            selectinload(Job.input_file),
            selectinload(Job.inputs).selectinload(JobInput.file),
            selectinload(Job.outputs),
        )
        .where(
            Job.owner_type == owner.owner_type,
            Job.owner_id == owner.owner_id,
            Job.idempotency_key == idempotency_key,
            Job.deleted_at.is_(None),
        )
    )


def create_single_job_record(
    *,
    db: Session,
    owner: OwnerRef,
    operation: str,
    input_files: list[StoredFile],
    output_format: str,
    raw_options: dict[str, Any],
    settings: Settings,
    idempotency_key: str | None = None,
    batch_id: UUID | None = None,
) -> tuple[Job, bool]:
    """Validate operation against registry and persist a QUEUED job. Returns (job, created)."""
    existing = find_existing_idempotent_job(db, owner, idempotency_key)
    if existing is not None:
        return existing, False

    spec = get_operation_spec(operation)
    if spec is None or not spec.enabled:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="OPERATION_NOT_AVAILABLE",
            message="The requested processing operation is not currently available.",
        )

    max_files = min(spec.max_files, settings.max_batch_files) if spec.max_files > 1 else 1
    if len(input_files) < spec.min_files or len(input_files) > max_files:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="INVALID_FILE_COUNT",
            message=f"Operation requires between {spec.min_files} and {max_files} file(s).",
        )

    out_fmt = output_format.strip().lower()
    for file_row in input_files:
        if not is_conversion_supported(
            operation, file_row.extension, out_fmt, require_enabled=True
        ):
            raise AppError(
                status_code=status.HTTP_400_BAD_REQUEST,
                error_code="UNSUPPORTED_CONVERSION",
                message=(
                    f"Cannot convert {file_row.extension.upper()} to {out_fmt.upper()} "
                    f"using {operation}."
                ),
            )

    normalized_options = validate_operation_options(operation, raw_options)
    now = datetime.now(UTC)
    expires_at = now + timedelta(seconds=settings.file_retention_seconds)

    job = Job(
        id=uuid4(),
        batch_id=batch_id,
        owner_type=owner.owner_type,
        owner_id=owner.owner_id,
        input_file_id=input_files[0].id,
        operation=operation,
        input_format=input_files[0].extension,
        output_format=out_fmt,
        options_json=normalized_options,
        idempotency_key=idempotency_key,
        status=JobStatus.QUEUED.value,
        progress_stage="Queued",
        attempt_count=0,
        expires_at=expires_at,
    )
    db.add(job)
    for pos, file_row in enumerate(input_files):
        db.add(JobInput(job_id=job.id, file_id=file_row.id, position=pos))
    db.add(
        JobEvent(
            job_id=job.id,
            event_type="status.queued",
            stage="Queued",
            message="Job queued for isolated worker processing.",
        )
    )

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        race_existing = find_existing_idempotent_job(db, owner, idempotency_key)
        if race_existing is not None:
            return race_existing, False
        raise

    loaded = db.scalar(
        select(Job)
        .options(
            selectinload(Job.input_file),
            selectinload(Job.inputs).selectinload(JobInput.file),
            selectinload(Job.outputs),
        )
        .where(Job.id == job.id)
    )
    if loaded is None:
        raise AppError(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="JOB_CREATE_FAILED",
            message="Failed to reload created job record.",
        )
    return loaded, True


def create_batch_job_records(
    *,
    db: Session,
    owner: OwnerRef,
    operation: str,
    input_files: list[StoredFile],
    output_format: str,
    raw_options: dict[str, Any],
    settings: Settings,
    idempotency_key: str | None = None,
) -> tuple[Batch, list[Job], list[UUID]]:
    """Create a Batch and one independent QUEUED Job per file. Returns (batch, jobs, new_ids)."""
    spec = get_operation_spec(operation)
    if spec is None or not spec.enabled or not spec.supports_batch:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="BATCH_NOT_SUPPORTED",
            message="Batch processing is not supported for this operation.",
        )
    if len(input_files) > settings.max_batch_files:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="BATCH_TOO_LARGE",
            message=f"Batch limit is {settings.max_batch_files} files.",
        )

    now = datetime.now(UTC)
    batch = Batch(
        id=uuid4(),
        owner_type=owner.owner_type,
        owner_id=owner.owner_id,
        operation=operation,
        expires_at=now + timedelta(seconds=settings.file_retention_seconds),
    )
    db.add(batch)
    db.flush()

    jobs: list[Job] = []
    newly_created_ids: list[UUID] = []
    for idx, file_row in enumerate(input_files):
        item_key = f"{idempotency_key}:{idx}" if idempotency_key else None
        job, created = create_single_job_record(
            db=db,
            owner=owner,
            operation=operation,
            input_files=[file_row],
            output_format=output_format,
            raw_options=raw_options,
            settings=settings,
            idempotency_key=item_key,
            batch_id=batch.id,
        )
        jobs.append(job)
        if created:
            newly_created_ids.append(job.id)
    return batch, jobs, newly_created_ids


def _sha256_file(path: Path) -> str:
    hasher = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(65_536):
            hasher.update(chunk)
    return hasher.hexdigest()


def run_job_with_engine(
    *,
    db: Session,
    storage: StorageBackend,
    settings: Settings,
    job_id: UUID,
    engine_resolver: Any,
) -> JobStatus:
    """Execute a queued/redelivered job idempotently with isolated temp dirs and row locking."""
    job = db.scalar(
        select(Job)
        .options(
            selectinload(Job.input_file),
            selectinload(Job.inputs).selectinload(JobInput.file),
            selectinload(Job.outputs),
        )
        .where(Job.id == job_id)
        .with_for_update()
    )
    if job is None or job.deleted_at is not None:
        return JobStatus.CANCELLED

    current = JobStatus(job.status)
    if current in TERMINAL_STATUSES:
        return current
    if job.outputs:
        # Idempotency guard: if an output row already exists, finalize instead of duplicating.
        if current != JobStatus.COMPLETED:
            db.add(transition_job(job, JobStatus.COMPLETED, message="Recovered existing output."))
            db.commit()
        return JobStatus.COMPLETED

    # Handle worker-loss redelivery if interrupted in PROCESSING.
    if current == JobStatus.PROCESSING:
        if job.attempt_count >= MAX_PROCESSING_ATTEMPTS:
            db.add(
                transition_job(
                    job,
                    JobStatus.FAILED,
                    error_code="WORKER_INTERRUPTED",
                    error_message="Processing was interrupted repeatedly and could not complete.",
                )
            )
            db.commit()
            return JobStatus.FAILED
        db.add(transition_job(job, JobStatus.QUEUED, message="Redelivered after worker loss."))
        db.commit()
        current = JobStatus(job.status)
    elif current in {JobStatus.VALIDATING, JobStatus.FINALIZING}:
        db.add(
            transition_job(
                job,
                JobStatus.FAILED,
                error_code="WORKER_INTERRUPTED",
                error_message="Processing was interrupted unexpectedly; please resubmit.",
            )
        )
        db.commit()
        return JobStatus.FAILED

    if current != JobStatus.QUEUED:
        return current

    job.attempt_count += 1
    attempt_num = job.attempt_count
    db.add(transition_job(job, JobStatus.VALIDATING, message=f"Attempt {attempt_num}: validating."))
    db.commit()

    work_base = Path(tempfile.gettempdir()) / "fileforge"
    work_base.mkdir(parents=True, exist_ok=True)
    work_dir = Path(tempfile.mkdtemp(prefix=f"job-{job.id}-a{attempt_num}-", dir=work_base))
    started_mono = time.monotonic()

    try:
        input_models = [ji.file for ji in job.inputs] if job.inputs else [job.input_file]
        if any(f is None or f.deleted_at is not None for f in input_models):
            raise ProcessingValidationError(
                "INPUT_MISSING", "One or more input files were deleted before processing."
            )

        engine: ProcessingEngine | None = engine_resolver(
            job.input_format, job.operation, job.output_format
        )
        if engine is None:
            raise ProcessingValidationError(
                "ENGINE_UNAVAILABLE", "No processing engine is enabled for this operation."
            )

        engine_inputs: list[EngineInputFile] = []
        in_dir = work_dir / "inputs"
        out_dir = work_dir / "outputs"
        in_dir.mkdir(parents=True, exist_ok=True)
        out_dir.mkdir(parents=True, exist_ok=True)

        for idx, file_row in enumerate(input_models):
            local_in = in_dir / f"{idx}_{file_row.id}.{file_row.extension}"
            storage.download_file(file_row.storage_key, local_in)
            engine_inputs.append(
                EngineInputFile(
                    path=local_in,
                    original_filename=file_row.original_filename,
                    detected_format=file_row.extension,
                    size_bytes=file_row.size_bytes,
                )
            )

        db.add(
            transition_job(job, JobStatus.PROCESSING, message="Processing inside isolated worker.")
        )
        db.commit()

        result = engine.process(
            engine_inputs,
            out_dir,
            job.operation,
            job.output_format,
            dict(job.options_json),
            progress_callback=None,
        )

        # Re-check cancellation before finalizing output
        db.refresh(job)
        if JobStatus(job.status) in TERMINAL_STATUSES or job.deleted_at is not None:
            return JobStatus(job.status)

        db.add(transition_job(job, JobStatus.FINALIZING, message="Uploading validated output."))
        db.commit()

        output_id = uuid4()
        storage_key = (
            f"outputs/{job.owner_id}/{job.id}/"
            f"attempt-{attempt_num}/{output_id}.{result.output_format}"
        )
        storage.put_file(storage_key, result.output_path, result.mime_type)

        output_size = result.output_path.stat().st_size
        checksum = _sha256_file(result.output_path)
        duration_ms = max(1, int((time.monotonic() - started_mono) * 1000))

        now = datetime.now(UTC)
        out_row = JobOutput(
            id=output_id,
            job_id=job.id,
            attempt_number=attempt_num,
            storage_key=storage_key,
            filename=result.output_filename,
            mime_type=result.mime_type,
            size_bytes=output_size,
            checksum_sha256=checksum,
            metadata_json=result.metadata,
            expires_at=now + timedelta(seconds=settings.file_retention_seconds),
        )
        db.add(out_row)
        job.processing_duration_ms = duration_ms
        db.add(transition_job(job, JobStatus.COMPLETED, message="Processing completed."))
        db.commit()
        return JobStatus.COMPLETED

    except ProcessingValidationError as exc:
        db.rollback()
        db.refresh(job)
        if JobStatus(job.status) not in TERMINAL_STATUSES:
            db.add(
                transition_job(
                    job,
                    JobStatus.FAILED,
                    error_code=exc.error_code,
                    error_message=exc.safe_message,
                )
            )
            db.commit()
        return JobStatus.FAILED
    except Exception as exc:
        logger.exception("worker_job_failed", job_id=str(job_id), exc_type=type(exc).__name__)
        db.rollback()
        db.refresh(job)
        if JobStatus(job.status) not in TERMINAL_STATUSES:
            db.add(
                transition_job(
                    job,
                    JobStatus.FAILED,
                    error_code="PROCESSING_FAILED",
                    error_message="File processing failed safely inside the worker sandbox.",
                )
            )
            db.commit()
        return JobStatus.FAILED
    finally:
        import shutil

        shutil.rmtree(work_dir, ignore_errors=True)
