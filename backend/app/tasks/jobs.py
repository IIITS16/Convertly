"""Celery task definitions for asynchronous file processing."""

from __future__ import annotations

from uuid import UUID

import structlog

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import get_session_factory
from app.processing.dispatcher import resolve_engine
from app.services.job_service import run_job_with_engine
from app.storage.s3 import get_storage_backend
from app.tasks.celery_app import celery_app

logger = structlog.get_logger(__name__)


@celery_app.task(name="fileforge.jobs.process", bind=True)
def process_job_task(self: object, job_id_str: str) -> str:
    """Process a queued job inside the isolated worker container."""
    _ = self
    configure_logging()
    settings = get_settings()
    storage = get_storage_backend()
    db = get_session_factory()()
    try:
        final_status = run_job_with_engine(
            db=db,
            storage=storage,
            settings=settings,
            job_id=UUID(job_id_str),
            engine_resolver=resolve_engine,
        )
        return final_status.value
    finally:
        db.close()
