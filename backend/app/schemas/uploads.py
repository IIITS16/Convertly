"""Pydantic schemas for file uploads and verified deletion responses."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class UploadedFileResponse(BaseModel):
    """Safe metadata returned after quarantine upload validation."""

    id: UUID
    original_filename: str
    detected_mime_type: str
    extension: str
    size_bytes: int
    checksum_sha256: str
    created_at: datetime
    expires_at: datetime


class DeleteVerificationResponse(BaseModel):
    """Verified deletion summary returned by immediate delete endpoints."""

    deleted_files: int
    deleted_jobs: int
    deleted_outputs: int
    storage_objects_removed: int
    verified: bool
