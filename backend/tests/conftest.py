"""Shared test defaults ensuring unit tests never require a host .env file."""

from __future__ import annotations

import os

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("APP_SECRET_KEY", "test-secret-key-at-least-32-chars-long")
os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://fileforge:testpass@postgres:5432/fileforge"
)
os.environ.setdefault("REDIS_URL", "redis://valkey:6379/0")
os.environ.setdefault("CELERY_BROKER_URL", "redis://valkey:6379/1")
os.environ.setdefault("CELERY_RESULT_BACKEND", "redis://valkey:6379/2")
os.environ.setdefault("S3_ENDPOINT_URL", "http://seaweedfs:8333")
os.environ.setdefault("S3_ACCESS_KEY", "test-access")
os.environ.setdefault("S3_SECRET_KEY", "test-secret")
