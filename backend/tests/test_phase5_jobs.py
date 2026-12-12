"""Phase 5 unit tests: job lifecycle, idempotency, option validation, worker recovery."""

from __future__ import annotations

import os
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, cast
from unittest.mock import patch
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.rate_limit import clear_test_rate_limits
from app.core.security import CSRF_COOKIE_NAME
from app.db.session import get_db
from app.main import create_app
from app.models.entities import (
    AnonymousSession,
    Batch,
    Job,
    JobEvent,
    JobInput,
    JobOutput,
    StoredFile,
)
from app.processing.base import (
    EngineInputFile,
    EngineResult,
    ProgressCallback,
    build_sanitized_subprocess_env,
)
from app.processing.options import parse_page_range, validate_operation_options
from app.processing.registry import OPERATIONS_BY_ID
from app.services.job_service import run_job_with_engine
from app.services.state_machine import JobStatus
from app.storage.s3 import get_storage_backend


class FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    def ensure_bucket(self) -> None:
        return None

    def put_file(self, key: str, source_path: Path, content_type: str) -> None:
        _ = content_type
        self.objects[key] = source_path.read_bytes()

    def download_file(self, key: str, dest_path: Path) -> None:
        dest_path.write_bytes(self.objects[key])

    def iter_object_chunks(self, key: str, chunk_size: int = 65536) -> Iterator[bytes]:
        data = self.objects[key]
        for idx in range(0, len(data), chunk_size):
            yield data[idx : idx + chunk_size]

    def object_exists(self, key: str) -> bool:
        return key in self.objects

    def delete_object(self, key: str) -> bool:
        self.objects.pop(key, None)
        return key not in self.objects

    def create_presigned_upload_url(
        self, key: str, content_type: str, expires_seconds: int = 300
    ) -> str:
        return f"http://seaweedfs:8333/{key}?ct={content_type}&exp={expires_seconds}"


class FakeScalarResult:
    def __init__(self, rows: list[object]) -> None:
        self._rows = rows

    def __iter__(self) -> Iterator[object]:
        return iter(self._rows)


class FakeJobDB:
    def __init__(self) -> None:
        self.sessions: dict[UUID, AnonymousSession] = {}
        self.files: dict[UUID, StoredFile] = {}
        self.batches: dict[UUID, Batch] = {}
        self.jobs: dict[UUID, Job] = {}
        self.outputs: dict[UUID, JobOutput] = {}

    def add(self, obj: object) -> None:
        now = datetime.now(UTC)
        if isinstance(obj, AnonymousSession):
            if obj.id is None:
                obj.id = uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.sessions[obj.id] = obj
        elif isinstance(obj, StoredFile):
            if obj.id is None:
                obj.id = uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.files[obj.id] = obj
        elif isinstance(obj, Batch):
            if obj.id is None:
                obj.id = uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.batches[obj.id] = obj
        elif isinstance(obj, Job):
            if obj.id is None:
                obj.id = uuid4()
            if obj.created_at is None:
                obj.created_at = now
            obj.inputs = []
            obj.outputs = []
            obj.events = []
            obj.input_file = self.files[obj.input_file_id]
            self.jobs[obj.id] = obj
        elif isinstance(obj, JobInput):
            if obj.id is None:
                obj.id = uuid4()
            obj.file = self.files[obj.file_id]
            self.jobs[obj.job_id].inputs.append(obj)
        elif isinstance(obj, JobOutput):
            if obj.id is None:
                obj.id = uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.outputs[obj.id] = obj
            self.jobs[obj.job_id].outputs.append(obj)
        elif isinstance(obj, JobEvent):
            if obj.id is None:
                obj.id = uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.job_id in self.jobs:
                self.jobs[obj.job_id].events.append(obj)

    def flush(self) -> None:
        return None

    def commit(self) -> None:
        return None

    def rollback(self) -> None:
        return None

    def refresh(self, _obj: object) -> None:
        return None

    def get(self, model: type[object], pk: UUID) -> object | None:
        if model is AnonymousSession:
            return self.sessions.get(pk)
        if model is StoredFile:
            return self.files.get(pk)
        if model is Batch:
            return self.batches.get(pk)
        if model is Job:
            return self.jobs.get(pk)
        return None

    def scalar(self, stmt: object) -> object | None:
        sql = str(stmt)
        params = stmt.compile().params  # type: ignore[attr-defined]
        if "FROM anonymous_sessions" in sql:
            now = datetime.now(UTC)
            token_hash = next((v for k, v in params.items() if "token_hash" in k), None)
            for s in self.sessions.values():
                if s.token_hash == token_hash and s.revoked_at is None and s.expires_at > now:
                    return s
            return None
        if "FROM jobs" in sql:
            if "jobs.idempotency_key =" in sql:
                idem = next((v for k, v in params.items() if "idempotency_key" in k), None)
                oid = next((v for k, v in params.items() if "owner_id" in k), None)
                for j in self.jobs.values():
                    if j.owner_id == oid and j.idempotency_key == idem and j.deleted_at is None:
                        return j
                return None
            jid = next((v for k, v in params.items() if k.startswith("id_")), None)
            return self.jobs.get(jid) if isinstance(jid, UUID) else None
        return None

    def scalars(self, stmt: object) -> FakeScalarResult:
        sql = str(stmt)
        params = stmt.compile().params  # type: ignore[attr-defined]
        if "FROM files" in sql:
            oid = next((v for k, v in params.items() if "owner_id" in k), None)
            return FakeScalarResult(
                [f for f in self.files.values() if f.owner_id == oid and f.deleted_at is None]
            )
        if "FROM jobs" in sql:
            bid = next((v for k, v in params.items() if "batch_id" in k), None)
            return FakeScalarResult(
                [j for j in self.jobs.values() if j.batch_id == bid and j.deleted_at is None]
            )
        return FakeScalarResult([])


class DummyImageEngine:
    def can_process(self, input_format: str, operation: str, output_format: str) -> bool:
        return input_format == "png" and operation == "image.convert" and output_format == "webp"

    def validate_options(self, operation: str, options: dict[str, Any]) -> dict[str, Any]:
        _ = operation
        return options

    def process(
        self,
        inputs: list[EngineInputFile],
        output_dir: Path,
        operation: str,
        output_format: str,
        options: dict[str, Any],
        progress_callback: ProgressCallback | None = None,
    ) -> EngineResult:
        _ = (operation, options, progress_callback)
        out = output_dir / f"converted.{output_format}"
        out.write_bytes(b"RIFF1234WEBPdata" + inputs[0].path.read_bytes())
        return EngineResult(
            output_path=out,
            output_filename=out.name,
            output_format=output_format,
            mime_type="image/webp",
            metadata={"width": 10, "height": 10},
        )

    def inspect_output(self, output_path: Path, output_format: str) -> dict[str, Any]:
        _ = (output_path, output_format)
        return {"width": 10, "height": 10}


def _settings() -> Settings:
    return Settings(
        app_env="test",
        app_secret_key="test-secret-key-at-least-32-chars-long",
        trusted_origins="http://localhost:3000",
        database_url="postgresql+psycopg://fileforge:pw@postgres:5432/fileforge",
        redis_url="redis://valkey:6379/0",
        celery_broker_url="redis://valkey:6379/1",
        celery_result_backend="redis://valkey:6379/2",
        s3_endpoint_url="http://seaweedfs:8333",
        s3_access_key="k",
        s3_secret_key="s",
    )


def test_option_validation_and_sanitized_subprocess_env() -> None:
    opts = validate_operation_options("image.convert", {"quality": 75, "preserve_metadata": True})
    assert opts["quality"] == 75
    assert opts["preserve_metadata"] is True

    with pytest.raises(AppError):
        validate_operation_options("image.convert", {"shell_cmd": "rm -rf /"})

    assert parse_page_range("1-2,4", 5) == [0, 1, 3]
    with pytest.raises(ValueError):
        parse_page_range("2-8", 5)

    with patch.dict(
        os.environ,
        {
            "APP_SECRET_KEY": "secret",
            "S3_SECRET_KEY": "s3secret",
            "DATABASE_URL": "pg://secret",
            "PATH": "/usr/bin",
        },
        clear=False,
    ):
        env = build_sanitized_subprocess_env()
        assert "APP_SECRET_KEY" not in env
        assert "S3_SECRET_KEY" not in env
        assert "DATABASE_URL" not in env
        assert env["PATH"] == "/usr/bin"


def test_job_creation_idempotency_and_ownership_authorization() -> None:
    clear_test_rate_limits()
    settings = _settings()
    db = FakeJobDB()
    storage = FakeStorage()
    app = create_app(settings)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_storage_backend] = lambda: storage

    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    enqueued: list[UUID] = []

    orig_spec = OPERATIONS_BY_ID["image.convert"]
    object.__setattr__(orig_spec, "enabled", True)
    try:
        with (
            patch("app.api.v1.jobs.enqueue_job", side_effect=lambda jid: enqueued.append(jid)),
            TestClient(app) as client_a,
            TestClient(app) as client_b,
        ):
            assert client_a.get("/api/v1/session").status_code == 200
            csrf_a = client_a.cookies.get(CSRF_COOKIE_NAME) or ""

            up = client_a.post(
                "/api/v1/uploads?kind=image",
                headers={"Origin": "http://localhost:3000", "X-CSRF-Token": csrf_a},
                files={"file": ("photo.png", png_bytes, "image/png")},
            )
            assert up.status_code == 201
            file_id = up.json()["id"]

            # Duplicate Idempotency-Key returns same job and enqueues once
            req_body = {
                "operation": "image.convert",
                "input_file_ids": [file_id],
                "output_format": "webp",
                "options": {"quality": 80},
            }
            j1 = client_a.post(
                "/api/v1/jobs",
                headers={
                    "Origin": "http://localhost:3000",
                    "X-CSRF-Token": csrf_a,
                    "Idempotency-Key": "idem-1",
                },
                json=req_body,
            )
            j2 = client_a.post(
                "/api/v1/jobs",
                headers={
                    "Origin": "http://localhost:3000",
                    "X-CSRF-Token": csrf_a,
                    "Idempotency-Key": "idem-1",
                },
                json=req_body,
            )
            assert j1.status_code == 201
            assert j2.status_code == 201
            assert j1.json()["id"] == j2.json()["id"]
            assert len(enqueued) == 1
            job_id = j1.json()["id"]

            # Visitor B cannot view, download, preview, or hijack Visitor A's job/file
            assert client_b.get("/api/v1/session").status_code == 200
            csrf_b = client_b.cookies.get(CSRF_COOKIE_NAME) or ""
            assert client_b.get(f"/api/v1/jobs/{job_id}").status_code == 403
            assert client_b.get(f"/api/v1/jobs/{job_id}/download").status_code == 403
            assert (
                client_b.post(
                    "/api/v1/jobs",
                    headers={"Origin": "http://localhost:3000", "X-CSRF-Token": csrf_b},
                    json=req_body,
                ).status_code
                == 403
            )
    finally:
        object.__setattr__(orig_spec, "enabled", False)


def test_worker_execution_idempotency_and_worker_kill_redelivery() -> None:
    settings = _settings()
    db = FakeJobDB()
    storage = FakeStorage()
    owner_id = uuid4()
    file_id = uuid4()
    key = f"quarantine/{owner_id}/{file_id}.png"
    storage.objects[key] = b"png-data"

    db.add(
        StoredFile(
            id=file_id,
            owner_type="anonymous",
            owner_id=owner_id,
            storage_key=key,
            original_filename="sample.png",
            detected_mime_type="image/png",
            extension="png",
            size_bytes=8,
            checksum_sha256="0" * 64,
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )
    )
    job = Job(
        id=uuid4(),
        owner_type="anonymous",
        owner_id=owner_id,
        input_file_id=file_id,
        operation="image.convert",
        input_format="png",
        output_format="webp",
        options_json={"quality": 80},
        status=JobStatus.PROCESSING.value,
        progress_stage="Converting",
        attempt_count=1,
        started_at=datetime.now(UTC),
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    db.add(job)
    db.add(JobInput(job_id=job.id, file_id=file_id, position=0))

    engine = DummyImageEngine()

    # Redelivery after a worker kill in PROCESSING (attempt 1 -> redelivered attempt 2 -> COMPLETED)
    status_after_redelivery = run_job_with_engine(
        db=cast(Session, db),
        storage=storage,
        settings=settings,
        job_id=job.id,
        engine_resolver=lambda *_args: engine,
    )
    assert status_after_redelivery == JobStatus.COMPLETED
    assert len(job.outputs) == 1
    assert job.attempt_count == 2

    # Second execution of already completed job is idempotent (still 1 output)
    second_status = run_job_with_engine(
        db=cast(Session, db),
        storage=storage,
        settings=settings,
        job_id=job.id,
        engine_resolver=lambda *_args: engine,
    )
    assert second_status == JobStatus.COMPLETED
    assert len(job.outputs) == 1

    # Repeatedly interrupted job transitions cleanly to FAILED when attempts exhausted
    failed_job = Job(
        id=uuid4(),
        owner_type="anonymous",
        owner_id=owner_id,
        input_file_id=file_id,
        operation="image.convert",
        input_format="png",
        output_format="webp",
        options_json={},
        status=JobStatus.PROCESSING.value,
        progress_stage="Converting",
        attempt_count=2,
        started_at=datetime.now(UTC),
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    db.add(failed_job)
    status_exhausted = run_job_with_engine(
        db=cast(Session, db),
        storage=storage,
        settings=settings,
        job_id=failed_job.id,
        engine_resolver=lambda *_args: engine,
    )
    assert status_exhausted == JobStatus.FAILED
    assert failed_job.error_code == "WORKER_INTERRUPTED"
    assert len(failed_job.outputs) == 0
