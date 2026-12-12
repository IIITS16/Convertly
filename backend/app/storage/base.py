"""Abstract storage interface so FileForge stays provider-agnostic."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Protocol


class StorageBackend(Protocol):
    """Protocol implemented by SeaweedFS S3 and production S3-compatible providers."""

    def ensure_bucket(self) -> None:
        """Ensure the private object storage bucket exists."""

    def put_file(self, key: str, source_path: Path, content_type: str) -> None:
        """Upload a local file cleanly to private storage."""

    def download_file(self, key: str, dest_path: Path) -> None:
        """Download a stored object into an isolated temporary file."""

    def iter_object_chunks(self, key: str, chunk_size: int = 65536) -> Iterator[bytes]:
        """Stream object bytes without loading the full object into memory."""

    def object_exists(self, key: str) -> bool:
        """Return True if object exists in storage."""

    def delete_object(self, key: str) -> bool:
        """Delete object and return True once verified absent."""

    def create_presigned_upload_url(
        self, key: str, content_type: str, expires_seconds: int = 300
    ) -> str:
        """Generate a short-lived single-object presigned upload URL."""
