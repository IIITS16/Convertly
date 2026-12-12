"""Phase 2 foundation unit tests: config, redaction, state machine, ownership, health."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.errors import AppError, InvalidStateTransitionError
from app.core.logging import redact_sensitive_processor
from app.main import create_app
from app.models.entities import Job
from app.processing.registry import (
    OPERATIONS,
    build_capabilities_response,
    is_conversion_supported,
)
from app.schemas.owner import OwnerRef
from app.services.ownership import is_owner, require_ownership
from app.services.state_machine import JobStatus, can_transition, transition_job


def _test_settings() -> Settings:
    return Settings(
        app_env="test",
        app_secret_key="test-secret-key-at-least-32-chars-long",
        database_url="postgresql+psycopg://user:secretpass@postgres:5432/fileforge",
        redis_url="redis://valkey:6379/0",
        celery_broker_url="redis://valkey:6379/1",
        celery_result_backend="redis://valkey:6379/2",
        s3_endpoint_url="http://seaweedfs:8333",
        s3_access_key="test-access",
        s3_secret_key="test-secret",
    )


def test_log_redaction_strips_secrets_and_url_passwords() -> None:
    event = {
        "event": "db_connect",
        "app_secret_key": "super-secret",
        "s3_secret_key": "s3-secret",
        "dsn": "postgresql+psycopg://fileforge:my_secret_pw@postgres:5432/fileforge",
        "nested": {"cookie_token": "abc123", "safe": "value"},
    }
    redacted = redact_sensitive_processor(None, "info", event)
    assert redacted["app_secret_key"] == "[REDACTED]"
    assert redacted["s3_secret_key"] == "[REDACTED]"
    assert "my_secret_pw" not in str(redacted["dsn"])
    assert redacted["nested"]["cookie_token"] == "[REDACTED]"
    assert redacted["nested"]["safe"] == "value"


def test_job_state_machine_enforces_legal_and_illegal_transitions() -> None:
    assert can_transition(JobStatus.QUEUED, JobStatus.VALIDATING)
    assert can_transition(JobStatus.PROCESSING, JobStatus.QUEUED)
    assert not can_transition(JobStatus.COMPLETED, JobStatus.PROCESSING)
    assert not can_transition(JobStatus.EXPIRED, JobStatus.QUEUED)

    now = datetime.now(UTC)
    job = Job(
        id=uuid4(),
        owner_type="anonymous",
        owner_id=uuid4(),
        input_file_id=uuid4(),
        operation="image.convert",
        input_format="png",
        output_format="webp",
        options_json={},
        status=JobStatus.QUEUED.value,
        progress_stage="Queued",
        attempt_count=0,
        expires_at=now + timedelta(hours=1),
    )

    event = transition_job(job, JobStatus.VALIDATING)
    assert job.status == JobStatus.VALIDATING.value
    assert job.started_at is not None
    assert event.stage == "Validating"

    transition_job(job, JobStatus.PROCESSING)
    transition_job(job, JobStatus.FINALIZING)
    transition_job(job, JobStatus.COMPLETED)
    assert job.completed_at is not None

    with pytest.raises(InvalidStateTransitionError):
        transition_job(job, JobStatus.PROCESSING)


def test_ownership_enforcement_rejects_missing_and_cross_owner() -> None:
    owner_a = OwnerRef(owner_type="anonymous", owner_id=uuid4())
    owner_b = OwnerRef(owner_type="anonymous", owner_id=uuid4())
    resource = SimpleNamespace(owner_type="anonymous", owner_id=owner_a.owner_id)

    assert is_owner(resource, owner_a)
    assert not is_owner(resource, owner_b)
    require_ownership(resource, owner_a, "Job")

    with pytest.raises(AppError) as not_found:
        require_ownership(None, owner_a, "Job")
    assert not_found.value.status_code == 404

    with pytest.raises(AppError) as forbidden:
        require_ownership(resource, owner_b, "Job")
    assert forbidden.value.status_code == 403


def test_capabilities_registry_derives_v1_scope_and_limits() -> None:
    settings = _test_settings()
    resp = build_capabilities_response(settings)
    assert resp.version == "v1"
    assert resp.retention_seconds == 3600
    assert resp.limits["max_image_upload_bytes"] == 20_971_520
    assert resp.limits["max_pdf_upload_bytes"] == 52_428_800
    ids = {op.id for op in resp.operations}
    assert {
        "image.convert",
        "image.compress",
        "image.target_size",
        "image.preset",
        "pdf.merge",
        "pdf.split",
        "pdf.images_to_pdf",
    } == ids
    # Office/audio/video must not be present in v1 registry
    assert all(not op_id.startswith(("office.", "media.")) for op_id in ids)
    assert is_conversion_supported("image.convert", "png", "webp", require_enabled=False)
    assert not is_conversion_supported("image.convert", "docx", "pdf", require_enabled=False)
    assert len(OPERATIONS) == 7


def test_health_and_capabilities_endpoints_and_safe_failure_reporting() -> None:
    app = create_app(_test_settings())

    @app.get("/test-crash")
    def crash_route() -> None:
        raise RuntimeError(
            "postgresql://user:supersecret@postgres:5432/db failed at /var/app/secret"
        )

    client = TestClient(app, raise_server_exceptions=False)

    live = client.get("/health/live")
    assert live.status_code == 200
    assert live.json() == {"status": "ok"}
    assert live.headers["X-Content-Type-Options"] == "nosniff"
    assert live.headers["X-Frame-Options"] == "DENY"

    caps = client.get("/api/v1/capabilities")
    assert caps.status_code == 200
    assert caps.json()["version"] == "v1"

    with (
        patch("app.api.v1.health.check_postgres", return_value="ok"),
        patch("app.api.v1.health.check_valkey", return_value="ok"),
        patch("app.api.v1.health.check_seaweedfs", return_value="ok"),
    ):
        ready = client.get("/health/ready")
        assert ready.status_code == 200
        assert ready.json()["status"] == "ready"

    with (
        patch("app.api.v1.health.check_postgres", side_effect=RuntimeError("password=secret")),
        patch("app.api.v1.health.check_valkey", return_value="ok"),
        patch("app.api.v1.health.check_seaweedfs", return_value="ok"),
    ):
        degraded = client.get("/health/ready")
        assert degraded.status_code == 503
        body = degraded.json()
        assert body["status"] == "degraded"
        assert body["dependencies"]["postgres"] == "unavailable"
        assert "secret" not in degraded.text

    crash = client.get("/test-crash")
    assert crash.status_code == 500
    crash_body = crash.json()
    assert crash_body["error"]["code"] == "INTERNAL_ERROR"
    assert "supersecret" not in crash.text
    assert "/var/app" not in crash.text
