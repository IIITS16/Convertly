"""Celery application configured with late ack, worker-lost rejection, and Beat cleanup."""

from __future__ import annotations

import os

from celery import Celery

BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://valkey:6379/1")
RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", "redis://valkey:6379/2")
JOB_TIMEOUT_SECONDS = int(os.getenv("JOB_TIMEOUT_SECONDS", "120"))

celery_app = Celery(
    "fileforge",
    broker=BROKER_URL,
    backend=RESULT_BACKEND,
    include=["app.tasks.jobs", "app.tasks.cleanup_task"],
)

celery_app.conf.update(
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    task_soft_time_limit=JOB_TIMEOUT_SECONDS,
    task_time_limit=JOB_TIMEOUT_SECONDS + 15,
    broker_transport_options={"visibility_timeout": JOB_TIMEOUT_SECONDS + 30},
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    beat_schedule={
        "cleanup-expired-every-5-minutes": {
            "task": "fileforge.maintenance.cleanup_expired",
            "schedule": 300.0,
        },
    },
)


@celery_app.task(name="fileforge.health.ping")
def ping() -> str:
    """Worker liveness task."""
    return "pong"
