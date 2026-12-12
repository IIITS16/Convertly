"""Anonymous session initialization and immediate verified purge endpoints."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import (
    enforce_origin_and_csrf,
    get_or_create_owner,
    rotate_anonymous_session,
)
from app.db.session import get_db
from app.schemas.owner import OwnerRef
from app.schemas.uploads import DeleteVerificationResponse
from app.services.cleanup import purge_owner_resources
from app.storage.s3 import S3StorageBackend, get_storage_backend

router = APIRouter(tags=["session"])


@router.get("/session")
def ensure_session(owner: Annotated[OwnerRef, Depends(get_or_create_owner)]) -> dict[str, str]:
    """Ensure the browser holds a signed HttpOnly anonymous session and CSRF token."""
    return {"status": "active", "owner_type": owner.owner_type}


@router.post("/session/rotate")
def rotate_session(
    request: Request,
    response: Response,
    owner: Annotated[OwnerRef, Depends(get_or_create_owner)],
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, str]:
    """Revoke the current anonymous session token and issue a fresh replacement."""
    enforce_origin_and_csrf(request, settings)
    rotate_anonymous_session(owner.owner_id, response, db, settings)
    return {"status": "rotated"}


@router.delete("/session/files", response_model=DeleteVerificationResponse)
def delete_session_files(
    request: Request,
    owner: Annotated[OwnerRef, Depends(get_or_create_owner)],
    db: Annotated[Session, Depends(get_db)],
    storage: Annotated[S3StorageBackend, Depends(get_storage_backend)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> DeleteVerificationResponse:
    """Immediately delete all uploads, jobs, and outputs for the active anonymous session."""
    enforce_origin_and_csrf(request, settings)
    return purge_owner_resources(db, storage, owner)
