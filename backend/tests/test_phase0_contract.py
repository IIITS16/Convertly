"""Phase 0 repository and configuration contract tests."""

from pathlib import Path

import app

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_package_version_defined() -> None:
    """Backend package exposes a non-empty semantic version string."""
    assert app.__version__ == "0.1.0"


def test_env_example_uses_seaweedfs_not_minio() -> None:
    """Verify .env.example honors Section 24.1 (SeaweedFS, no MinIO) and separate upload caps."""
    env_example = REPO_ROOT / ".env.example"
    assert env_example.exists(), ".env.example must exist at repo root"
    content = env_example.read_text(encoding="utf-8")

    assert "minio" not in content.lower()
    assert "S3_ENDPOINT_URL=http://seaweedfs:8333" in content
    assert "MAX_IMAGE_UPLOAD_BYTES=" in content
    assert "MAX_PDF_UPLOAD_BYTES=" in content
    assert "FILE_RETENTION_SECONDS=" in content


def test_env_example_has_no_duplicate_keys() -> None:
    """Ensure .env.example defines each environment variable exactly once."""
    env_example = REPO_ROOT / ".env.example"
    seen: set[str] = set()
    for raw_line in env_example.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key = line.split("=", 1)[0].strip()
        assert key not in seen, f"Duplicate env key in .env.example: {key}"
        seen.add(key)
