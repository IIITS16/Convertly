"""Upload, metadata, and safe image preview endpoints."""

from __future__ import annotations

import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.rate_limit import client_ip_from_request, enforce_rate_limit
from app.core.security import enforce_origin_and_csrf, get_or_create_owner, require_existing_owner
from app.db.session import get_db
from app.models.entities import StoredFile
from app.schemas.owner import OwnerRef
from app.schemas.uploads import UploadedFileResponse
from app.services.cleanup import collect_session_usage
from app.services.ownership import require_ownership
from app.services.upload_inspector import stream_and_inspect_upload
from app.storage.s3 import S3StorageBackend, get_storage_backend

router = APIRouter(tags=["uploads"])

MAX_ACTIVE_FILES_PER_SESSION = 50
MAX_ACTIVE_BYTES_PER_SESSION = 250 * 1024 * 1024


def _to_upload_response(row: StoredFile) -> UploadedFileResponse:
    return UploadedFileResponse(
        id=row.id,
        original_filename=row.original_filename,
        detected_mime_type=row.detected_mime_type,
        extension=row.extension,
        size_bytes=row.size_bytes,
        checksum_sha256=row.checksum_sha256,
        created_at=row.created_at,
        expires_at=row.expires_at,
    )


@router.post("/uploads", response_model=UploadedFileResponse, status_code=status.HTTP_201_CREATED)
async def create_upload(
    request: Request,
    response: Response,
    file: Annotated[UploadFile, File(...)],
    owner: Annotated[OwnerRef, Depends(get_or_create_owner)],
    db: Annotated[Session, Depends(get_db)],
    storage: Annotated[S3StorageBackend, Depends(get_storage_backend)],
    settings: Annotated[Settings, Depends(get_settings)],
    kind: Annotated[str, Query()] = "auto",
) -> UploadedFileResponse:
    """Validate upload cheaply (size + signature), store in SeaweedFS, and save metadata."""
    enforce_origin_and_csrf(request, settings)

    ip = client_ip_from_request(request)
    enforce_rate_limit(
        scope="upload_ip",
        identifier=ip,
        limit=settings.rate_limit_upload_per_minute,
        window_seconds=60,
        settings=settings,
    )
    enforce_rate_limit(
        scope="upload_session",
        identifier=str(owner.owner_id),
        limit=settings.rate_limit_upload_per_minute,
        window_seconds=60,
        settings=settings,
    )

    active_count, active_bytes = collect_session_usage(db, owner.owner_id)
    if active_count >= MAX_ACTIVE_FILES_PER_SESSION or active_bytes >= MAX_ACTIVE_BYTES_PER_SESSION:
        raise AppError(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            error_code="SESSION_QUOTA_EXCEEDED",
            message=(
                "Active session storage quota reached. Delete existing files before uploading more."
            ),
        )

    file_id = uuid4()
    with tempfile.TemporaryDirectory(prefix="ff-upload-") as tmp_dir:
        tmp_path = Path(tmp_dir) / f"{file_id}.bin"
        inspected = await stream_and_inspect_upload(
            file,
            kind_hint=kind,
            dest_path=tmp_path,
            settings=settings,
        )
        storage_key = f"quarantine/{owner.owner_id}/{file_id}.{inspected.detected_format}"
        storage.put_file(storage_key, tmp_path, inspected.detected_mime_type)

    now = datetime.now(UTC)
    row = StoredFile(
        id=file_id,
        owner_type=owner.owner_type,
        owner_id=owner.owner_id,
        session_id=owner.owner_id if owner.owner_type == "anonymous" else None,
        storage_key=storage_key,
        original_filename=inspected.sanitized_filename,
        detected_mime_type=inspected.detected_mime_type,
        extension=inspected.detected_format,
        size_bytes=inspected.size_bytes,
        checksum_sha256=inspected.checksum_sha256,
        expires_at=now + timedelta(seconds=settings.file_retention_seconds),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _to_upload_response(row)


@router.get("/uploads/{file_id}", response_model=UploadedFileResponse)
def get_upload_metadata(
    file_id: UUID,
    owner: Annotated[OwnerRef, Depends(require_existing_owner)],
    db: Annotated[Session, Depends(get_db)],
) -> UploadedFileResponse:
    """Return uploaded file metadata strictly for its owner."""
    row = require_ownership(db.get(StoredFile, file_id), owner, "File")
    if row.deleted_at is not None or row.expires_at <= datetime.now(UTC):
        raise AppError(
            status_code=status.HTTP_410_GONE,
            error_code="FILE_EXPIRED",
            message="This uploaded file has been deleted or expired.",
        )
    return _to_upload_response(row)


@router.get("/uploads/{file_id}/preview")
def preview_uploaded_image(
    file_id: UUID,
    owner: Annotated[OwnerRef, Depends(require_existing_owner)],
    db: Annotated[Session, Depends(get_db)],
    storage: Annotated[S3StorageBackend, Depends(get_storage_backend)],
) -> StreamingResponse:
    """Stream original uploaded image for comparison slider strictly to its owner."""
    row = require_ownership(db.get(StoredFile, file_id), owner, "File")
    if row.deleted_at is not None or row.expires_at <= datetime.now(UTC):
        raise AppError(
            status_code=status.HTTP_410_GONE,
            error_code="FILE_EXPIRED",
            message="This uploaded file has been deleted or expired.",
        )
    if row.extension not in {"jpeg", "png", "webp"}:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="PREVIEW_UNSUPPORTED",
            message="Preview is only available for supported image formats.",
        )

    return StreamingResponse(
        storage.iter_object_chunks(row.storage_key),
        media_type=row.detected_mime_type,
        headers={
            "Content-Disposition": "inline",
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
