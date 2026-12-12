"""Minimal Phase 1 Celery app (expanded in Phase 5)."""

from __future__ import annotations

import os

from celery import Celery

BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://valkey:6379/1")
RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", "redis://valkey:6379/2")

celery_app = Celery("fileforge", broker=BROKER_URL, backend=RESULT_BACKEND)
celery_app.conf.update(
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
)


@celery_app.task(name="fileforge.health.ping")
def ping() -> str:
    """Simple Phase 1 worker health task."""
    return "pong"
