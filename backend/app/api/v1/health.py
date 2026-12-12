"""Health and dependency readiness endpoints."""

from __future__ import annotations

from typing import Any

import boto3
import redis
import structlog
from botocore.config import Config as BotoConfig
from fastapi import APIRouter, Response, status
from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.db.session import get_engine

logger = structlog.get_logger(__name__)
router = APIRouter(tags=["health"])


def check_postgres() -> str:
    """Verify PostgreSQL connectivity via a lightweight SELECT 1 query."""
    engine = get_engine()
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return "ok"


def check_valkey(settings: Settings) -> str:
    """Verify Valkey broker connectivity via PING."""
    client = redis.Redis.from_url(settings.redis_url, socket_connect_timeout=2, socket_timeout=2)
    try:
        if not client.ping():
            raise RuntimeError("Valkey ping returned false")
    finally:
        client.close()
    return "ok"


def check_seaweedfs(settings: Settings) -> str:
    """Verify SeaweedFS S3 gateway connectivity."""
    client = boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint_url,
        aws_access_key_id=settings.s3_access_key,
        aws_secret_access_key=settings.s3_secret_key,
        region_name=settings.s3_region,
        config=BotoConfig(connect_timeout=2, read_timeout=3, retries={"max_attempts": 1}),
    )
    client.list_buckets()
    return "ok"


@router.get("/health/live")
def health_live() -> dict[str, str]:
    """Process liveness check."""
    return {"status": "ok"}


@router.get("/health/ready")
def health_ready(response: Response) -> dict[str, Any]:
    """Dependency readiness check with safe redacted error reporting."""
    settings = get_settings()
    checks: dict[str, str] = {}
    healthy = True

    for name, fn in (
        ("postgres", check_postgres),
        ("valkey", lambda: check_valkey(settings)),
        ("seaweedfs", lambda: check_seaweedfs(settings)),
    ):
        try:
            checks[name] = fn()
        except Exception as exc:
            healthy = False
            checks[name] = "unavailable"
            logger.warning("readiness_check_failed", dependency=name, exc_type=type(exc).__name__)

    if not healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {"status": "degraded", "dependencies": checks}

    return {"status": "ready", "dependencies": checks}
