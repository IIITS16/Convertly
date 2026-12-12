"""Phase 11 security verification tests: rate limits, headers, CORS, prod hardening."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.core.rate_limit import clear_test_rate_limits
from app.core.security import CSRF_COOKIE_NAME
from app.db.session import get_db
from app.main import create_app
from app.storage.s3 import get_storage_backend
from tests.test_phase4_uploads_and_security import FakeDB, FakeStorage


def _sec_settings(*, app_env: str = "test", upload_rpm: int = 3) -> Settings:
    return Settings(
        app_env=app_env,
        app_secret_key="test-secret-key-at-least-32-chars-long",
        cors_allowed_origins="http://localhost:3000",
        trusted_origins="http://localhost:3000",
        database_url="postgresql+psycopg://fileforge:pw@postgres:5432/fileforge",
        redis_url="redis://valkey:6379/0",
        celery_broker_url="redis://valkey:6379/1",
        celery_result_backend="redis://valkey:6379/2",
        s3_endpoint_url="http://seaweedfs:8333",
        s3_access_key="k",
        s3_secret_key="s",
        rate_limit_upload_per_minute=upload_rpm,
        rate_limit_job_per_minute=upload_rpm,
    )


def test_rate_limit_blocks_excess_uploads() -> None:
    clear_test_rate_limits()
    settings = _sec_settings(upload_rpm=2)
    db = FakeDB()
    storage = FakeStorage()
    app = create_app(settings)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_storage_backend] = lambda: storage

    valid_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    with TestClient(app) as client:
        assert client.get("/api/v1/session").status_code == 200
        csrf = client.cookies.get(CSRF_COOKIE_NAME) or ""
        hdrs = {"Origin": "http://localhost:3000", "X-CSRF-Token": csrf}

        for _ in range(2):
            r = client.post(
                "/api/v1/uploads?kind=image",
                headers=hdrs,
                files={"file": ("ok.png", valid_png, "image/png")},
            )
            assert r.status_code == 201

        blocked = client.post(
            "/api/v1/uploads?kind=image",
            headers=hdrs,
            files={"file": ("ok.png", valid_png, "image/png")},
        )
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"


def test_production_mode_disables_docs_and_sets_secure_cookies_and_cors() -> None:
    prod_settings = _sec_settings(app_env="production")
    db = FakeDB()
    app = create_app(prod_settings)
    app.dependency_overrides[get_settings] = lambda: prod_settings
    app.dependency_overrides[get_db] = lambda: db

    client = TestClient(app)
    assert client.get("/docs").status_code == 404
    assert client.get("/redoc").status_code == 404

    sess = client.get("/api/v1/session")
    assert sess.status_code == 200
    set_cookie_headers = sess.headers.get_list("set-cookie")
    assert any("HttpOnly" in c and "Secure" in c for c in set_cookie_headers)

    # Disallowed CORS origin does not receive Access-Control-Allow-Origin
    preflight = client.options(
        "/api/v1/capabilities",
        headers={
            "Origin": "https://attacker.invalid",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in {k.lower() for k in preflight.headers}

    # Allowed origin receives exact echo
    allowed = client.get("/api/v1/capabilities", headers={"Origin": "http://localhost:3000"})
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert allowed.headers.get("x-content-type-options") == "nosniff"
    assert allowed.headers.get("x-frame-options") == "DENY"
    _ = (SimpleNamespace, patch)
