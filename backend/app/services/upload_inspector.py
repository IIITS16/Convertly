"""Cheap API-tier upload checks: filename sanitization, byte limits, and magic-byte headers.

IMPORTANT (MASTER_PLAN Section 24.4):
This module MUST NOT import PIL, pypdf, or any deep parser. Deep parsing happens only
inside the isolated worker after quarantine upload.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

from fastapi import UploadFile, status

from app.core.config import Settings
from app.core.errors import AppError

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")
_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._ -]+")

_EXT_TO_FORMAT: dict[str, str] = {
    ".jpg": "jpeg",
    ".jpeg": "jpeg",
    ".png": "png",
    ".webp": "webp",
    ".pdf": "pdf",
}

_FORMAT_MIME: dict[str, str] = {
    "jpeg": "image/jpeg",
    "png": "image/png",
    "webp": "image/webp",
    "pdf": "application/pdf",
}


@dataclass(frozen=True)
class InspectedUpload:
    """Validated metadata produced by streaming upload to a local temp file."""

    sanitized_filename: str
    detected_format: str
    detected_mime_type: str
    size_bytes: int
    checksum_sha256: str


def sanitize_display_filename(raw_name: str | None) -> str:
    """Strip paths, traversal segments, and unsafe characters for display only."""
    if not raw_name:
        return "upload"
    cleaned = raw_name.replace("\\", "/").split("/")[-1]
    cleaned = _CONTROL_CHARS_RE.sub("", cleaned).strip()
    if cleaned in {"", ".", ".."}:
        return "upload"
    cleaned = cleaned.replace("..", ".")
    cleaned = _SAFE_FILENAME_RE.sub("_", cleaned).strip(" .")
    if not cleaned:
        return "upload"
    return cleaned[:200]


def detect_magic_format(header: bytes) -> str | None:
    """Identify supported v1 format solely from leading file signature bytes."""
    if len(header) >= 3 and header[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if len(header) >= 8 and header[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "webp"
    stripped = header[:1024].lstrip(b"\x00\t\n\r \xef\xbb\xbf")
    if stripped.startswith(b"%PDF-"):
        return "pdf"
    return None


async def stream_and_inspect_upload(
    upload: UploadFile,
    *,
    kind_hint: str,
    dest_path: Path,
    settings: Settings,
) -> InspectedUpload:
    """Stream upload to dest_path while enforcing size caps, extension, and magic signature."""
    if kind_hint not in {"image", "pdf", "auto"}:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="INVALID_UPLOAD_KIND",
            message="Upload kind must be image, pdf, or auto.",
        )

    display_name = sanitize_display_filename(upload.filename)
    ext = Path(display_name).suffix.lower()
    claimed_format = _EXT_TO_FORMAT.get(ext)
    if claimed_format is None:
        raise AppError(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            error_code="UNSUPPORTED_FILE_TYPE",
            message="Unsupported file extension. Allowed: JPG, JPEG, PNG, WebP, PDF.",
        )

    if kind_hint == "image" and claimed_format == "pdf":
        raise AppError(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            error_code="UNSUPPORTED_FILE_TYPE",
            message="This tool accepts JPEG, PNG, or WebP images only.",
        )
    if kind_hint == "pdf" and claimed_format != "pdf":
        raise AppError(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            error_code="UNSUPPORTED_FILE_TYPE",
            message="This tool accepts PDF files only.",
        )

    max_bytes = (
        settings.max_pdf_upload_bytes
        if claimed_format == "pdf"
        else settings.max_image_upload_bytes
    )

    hasher = hashlib.sha256()
    total_bytes = 0
    header_buf = bytearray()

    with dest_path.open("wb") as out:
        while True:
            chunk = await upload.read(65_536)
            if not chunk:
                break
            total_bytes += len(chunk)
            if total_bytes > max_bytes:
                raise AppError(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    error_code="FILE_TOO_LARGE",
                    message=f"File exceeds the maximum allowed limit of {max_bytes} bytes.",
                )
            if len(header_buf) < 1024:
                needed = 1024 - len(header_buf)
                header_buf.extend(chunk[:needed])
            hasher.update(chunk)
            out.write(chunk)

    if total_bytes == 0:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="EMPTY_FILE",
            message="Uploaded file is empty.",
        )

    detected = detect_magic_format(bytes(header_buf))
    if detected is None or detected != claimed_format:
        raise AppError(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            error_code="UNSUPPORTED_FILE_TYPE",
            message="File content signature does not match a supported format.",
        )

    return InspectedUpload(
        sanitized_filename=display_name,
        detected_format=detected,
        detected_mime_type=_FORMAT_MIME[detected],
        size_bytes=total_bytes,
        checksum_sha256=hasher.hexdigest(),
    )
