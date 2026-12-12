"""Phase 4 unit tests: upload security, anonymous ownership, CSRF, storage, cleanup."""

from __future__ import annotations

import ast
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import cast
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.rate_limit import clear_test_rate_limits
from app.core.security import CSRF_COOKIE_NAME, hash_session_token
from app.db.session import get_db
from app.main import create_app
from app.models.entities import AnonymousSession, StoredFile
from app.services.cleanup import sweep_expired_resources
from app.services.upload_inspector import detect_magic_format, sanitize_display_filename
from app.storage.s3 import get_storage_backend


class FakeStorage:
    """In-memory S3 backend substitute for isolated unit tests."""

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
        return f"http://seaweedfs:8333/test/{key}?ct={content_type}&exp={expires_seconds}"


class FakeScalarResult:
    def __init__(self, rows: list[object]) -> None:
        self._rows = rows

    def __iter__(self) -> Iterator[object]:
        return iter(self._rows)


class FakeDB:
    """Minimal in-memory session matching SQLAlchemy ORM usage in upload/session APIs."""

    def __init__(self) -> None:
        self.sessions: dict[UUID, AnonymousSession] = {}
        self.files: dict[UUID, StoredFile] = {}

    def add(self, obj: object) -> None:
        if isinstance(obj, AnonymousSession):
            if obj.id is None:
                obj.id = uuid4()
            if obj.created_at is None:
                obj.created_at = datetime.now(UTC)
            self.sessions[obj.id] = obj
        elif isinstance(obj, StoredFile):
            if obj.id is None:
                obj.id = uuid4()
            if obj.created_at is None:
                obj.created_at = datetime.now(UTC)
            self.files[obj.id] = obj

    def commit(self) -> None:
        return None

    def refresh(self, _obj: object) -> None:
        return None

    def get(self, model: type[object], pk: UUID) -> object | None:
        if model is AnonymousSession:
            return self.sessions.get(pk)
        if model is StoredFile:
            return self.files.get(pk)
        return None

    def scalar(self, stmt: object) -> object | None:
        sql_str = str(stmt)
        if "FROM anonymous_sessions" in sql_str:
            now = datetime.now(UTC)
            params = stmt.compile().params  # type: ignore[attr-defined]
            target_hash = next(
                (v for k, v in params.items() if "token_hash" in k),
                None,
            )
            for row in self.sessions.values():
                if (
                    row.token_hash == target_hash
                    and row.revoked_at is None
                    and row.expires_at > now
                ):
                    return row
        return None

    def scalars(self, stmt: object) -> FakeScalarResult:
        sql_str = str(stmt)
        if "FROM files" in sql_str:
            now = datetime.now(UTC)
            if "expires_at <=" in sql_str:
                return FakeScalarResult(
                    [f for f in self.files.values() if f.deleted_at is None and f.expires_at <= now]
                )
            params = stmt.compile().params  # type: ignore[attr-defined]
            owner_id = next((v for k, v in params.items() if "owner_id" in k), None)
            return FakeScalarResult(
                [f for f in self.files.values() if f.owner_id == owner_id and f.deleted_at is None]
            )
        return FakeScalarResult([])


def _build_settings(max_image_bytes: int = 20_971_520) -> Settings:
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
        max_image_upload_bytes=max_image_bytes,
        max_pdf_upload_bytes=2048,
    )


def test_filename_sanitization_and_magic_detection() -> None:
    assert sanitize_display_filename("../../etc/passwd") == "passwd"
    assert sanitize_display_filename(r"C:\fakepath\my photo?.png") == "my photo_.png"
    assert sanitize_display_filename("..") == "upload"
    assert detect_magic_format(b"\xff\xd8\xff\xe0hello") == "jpeg"
    assert detect_magic_format(b"\x89PNG\r\n\x1a\nxxxx") == "png"
    assert detect_magic_format(b"RIFF1234WEBPxxxx") == "webp"
    assert detect_magic_format(b"%PDF-1.7\n") == "pdf"
    assert detect_magic_format(b"<html><script>alert(1)</script></html>") is None


def test_api_upload_inspector_does_not_import_deep_parsers() -> None:
    path = Path(__file__).resolve().parents[1] / "app" / "services" / "upload_inspector.py"
    tree = ast.parse(path.read_text(encoding="utf-8"))
    imported: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imported.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module:
            imported.add(node.module.split(".")[0])
    assert "PIL" not in imported
    assert "pypdf" not in imported


def test_upload_validation_csrf_and_cross_session_authorization() -> None:
    clear_test_rate_limits()
    settings = _build_settings(max_image_bytes=1024)
    db = FakeDB()
    storage = FakeStorage()
    app = create_app(settings)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_storage_backend] = lambda: storage

    valid_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32

    with TestClient(app) as client_a, TestClient(app) as client_b:
        # 1. Initialize anonymous session for Visitor A
        s_resp = client_a.get("/api/v1/session")
        assert s_resp.status_code == 200
        csrf_a = client_a.cookies.get(CSRF_COOKIE_NAME)
        assert csrf_a

        # 2. Reject spoofed Origin
        bad_origin = client_a.post(
            "/api/v1/uploads?kind=image",
            headers={"Origin": "https://evil.example", "X-CSRF-Token": csrf_a},
            files={"file": ("../../evil.png", valid_png, "image/png")},
        )
        assert bad_origin.status_code == 403

        # 3. Reject missing CSRF header when session cookie present
        no_csrf = client_a.post(
            "/api/v1/uploads?kind=image",
            headers={"Origin": "http://localhost:3000"},
            files={"file": ("test.png", valid_png, "image/png")},
        )
        assert no_csrf.status_code == 403

        # 4. Reject misleading extension (HTML claiming .png)
        spoofed = client_a.post(
            "/api/v1/uploads?kind=image",
            headers={"Origin": "http://localhost:3000", "X-CSRF-Token": csrf_a},
            files={"file": ("fake.png", b"<html>alert</html>", "image/png")},
        )
        assert spoofed.status_code == 415

        # 5. Reject oversized image (> 1024 bytes configured above)
        oversized = client_a.post(
            "/api/v1/uploads?kind=image",
            headers={"Origin": "http://localhost:3000", "X-CSRF-Token": csrf_a},
            files={"file": ("big.png", b"\x89PNG\r\n\x1a\n" + b"x" * 2048, "image/png")},
        )
        assert oversized.status_code == 413

        # 6. Valid PNG upload succeeds with server-generated key & sanitized name
        ok = client_a.post(
            "/api/v1/uploads?kind=image",
            headers={"Origin": "http://localhost:3000", "X-CSRF-Token": csrf_a},
            files={"file": ("../../my<script>.png", valid_png, "image/png")},
        )
        assert ok.status_code == 201
        payload = ok.json()
        file_id = UUID(payload["id"])
        assert payload["extension"] == "png"
        assert "/" not in payload["original_filename"]
        assert "<" not in payload["original_filename"]
        stored_row = db.files[file_id]
        assert stored_row.storage_key.startswith("quarantine/")
        assert "my" not in stored_row.storage_key
        assert storage.object_exists(stored_row.storage_key)

        # 7. Visitor B without session gets 401; with own session gets 403
        unauth = client_b.get(f"/api/v1/uploads/{file_id}")
        assert unauth.status_code == 401
        assert client_b.get("/api/v1/session").status_code == 200
        forbidden = client_b.get(f"/api/v1/uploads/{file_id}")
        assert forbidden.status_code == 403
        forbidden_preview = client_b.get(f"/api/v1/uploads/{file_id}/preview")
        assert forbidden_preview.status_code == 403

        # 8. Owner A can read metadata and preview, then wipe immediately
        assert client_a.get(f"/api/v1/uploads/{file_id}").status_code == 200
        assert client_a.get(f"/api/v1/uploads/{file_id}/preview").content == valid_png

        purged = client_a.delete(
            "/api/v1/session/files",
            headers={"Origin": "http://localhost:3000", "X-CSRF-Token": csrf_a},
        )
        assert purged.status_code == 200
        assert purged.json()["verified"] is True
        assert purged.json()["deleted_files"] == 1
        assert not storage.object_exists(stored_row.storage_key)
        assert client_a.get(f"/api/v1/uploads/{file_id}").status_code == 410


def test_sweep_expired_resources_cleans_storage_and_stale_tmp(tmp_path: Path) -> None:
    db = FakeDB()
    storage = FakeStorage()
    settings = _build_settings()

    expired_id = uuid4()
    key = f"quarantine/anon/{expired_id}.png"
    storage.objects[key] = b"bytes"
    db.add(
        StoredFile(
            id=expired_id,
            owner_type="anonymous",
            owner_id=uuid4(),
            storage_key=key,
            original_filename="old.png",
            detected_mime_type="image/png",
            extension="png",
            size_bytes=5,
            checksum_sha256=hash_session_token("abc"),
            expires_at=datetime.now(UTC) - timedelta(minutes=5),
        )
    )

    stale_dir = tmp_path / "job-stale-123"
    stale_dir.mkdir()
    (stale_dir / "temp.bin").write_bytes(b"123")
    old_mtime = (datetime.now(UTC) - timedelta(hours=2)).timestamp()
    import os

    os.utime(stale_dir, (old_mtime, old_mtime))

    stats = sweep_expired_resources(cast(Session, db), storage, settings, temp_root=tmp_path)
    assert stats["expired_files"] == 1
    assert stats["stale_temp_dirs"] == 1
    assert not storage.object_exists(key)
    assert not stale_dir.exists()
    _ = SimpleNamespace()  # ensure clean typing
