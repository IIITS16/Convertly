"""Anonymous session authentication, signed HttpOnly cookies, and Origin/CSRF validation."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated
from urllib.parse import urlparse
from uuid import UUID

from fastapi import Depends, Request, Response, status
from itsdangerous import BadSignature, URLSafeSerializer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.session import get_db
from app.models.entities import AnonymousSession
from app.schemas.owner import OwnerRef

CSRF_COOKIE_NAME = "fileforge_csrf"
_COOKIE_SALT = "fileforge-anon-session-v1"


def _serializer(settings: Settings) -> URLSafeSerializer:
    return URLSafeSerializer(settings.app_secret_key, salt=_COOKIE_SALT)


def hash_session_token(raw_token: str) -> str:
    """Return hex SHA-256 hash stored server-side instead of raw token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def sign_session_token(raw_token: str, settings: Settings) -> str:
    """Sign raw session token for storage in HttpOnly cookie."""
    return _serializer(settings).dumps({"t": raw_token})


def unsign_session_token(cookie_value: str, settings: Settings) -> str | None:
    """Verify cookie signature and return raw session token, or None if invalid."""
    try:
        payload = _serializer(settings).loads(cookie_value)
    except BadSignature:
        return None
    if not isinstance(payload, dict):
        return None
    token = payload.get("t")
    return token if isinstance(token, str) and len(token) >= 24 else None


def _origin_of(url_or_origin: str) -> str:
    parsed = urlparse(url_or_origin.strip())
    if not parsed.scheme or not parsed.netloc:
        return ""
    return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"


def enforce_origin_and_csrf(request: Request, settings: Settings) -> None:
    """Verify Origin/Referer allowlist and double-submit CSRF token on mutating calls."""
    origin_hdr = request.headers.get("origin")
    referer_hdr = request.headers.get("referer")
    allowed = {_origin_of(o) for o in settings.trusted_origins_list if _origin_of(o)}

    if origin_hdr:
        if _origin_of(origin_hdr) not in allowed:
            raise AppError(
                status_code=status.HTTP_403_FORBIDDEN,
                error_code="CSRF_ORIGIN_DENIED",
                message="Request origin is not permitted.",
            )
    elif referer_hdr and _origin_of(referer_hdr) not in allowed:
        raise AppError(
            status_code=status.HTTP_403_FORBIDDEN,
            error_code="CSRF_ORIGIN_DENIED",
            message="Request referer origin is not permitted.",
        )

    session_cookie = request.cookies.get(settings.session_cookie_name)
    if session_cookie:
        csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)
        csrf_header = request.headers.get("x-csrf-token")
        if not csrf_cookie or not csrf_header or not hmac.compare_digest(csrf_cookie, csrf_header):
            raise AppError(
                status_code=status.HTTP_403_FORBIDDEN,
                error_code="CSRF_TOKEN_INVALID",
                message="Missing or invalid CSRF protection token.",
            )


def _issue_new_session(db: Session, response: Response, settings: Settings) -> AnonymousSession:
    raw_token = secrets.token_urlsafe(32)
    csrf_token = secrets.token_urlsafe(24)
    now = datetime.now(UTC)
    session_row = AnonymousSession(
        token_hash=hash_session_token(raw_token),
        expires_at=now + timedelta(seconds=settings.session_ttl_seconds),
    )
    db.add(session_row)
    db.commit()
    db.refresh(session_row)

    signed = sign_session_token(raw_token, settings)
    response.set_cookie(
        key=settings.session_cookie_name,
        value=signed,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=settings.session_ttl_seconds,
        httponly=False,
        secure=settings.is_production,
        samesite="lax",
        path="/",
    )
    return session_row


def _resolve_existing_session(
    request: Request, db: Session, settings: Settings
) -> AnonymousSession | None:
    signed_cookie = request.cookies.get(settings.session_cookie_name)
    if not signed_cookie:
        return None
    raw_token = unsign_session_token(signed_cookie, settings)
    if not raw_token:
        return None

    token_digest = hash_session_token(raw_token)
    now = datetime.now(UTC)
    row = db.scalar(
        select(AnonymousSession).where(
            AnonymousSession.token_hash == token_digest,
            AnonymousSession.revoked_at.is_(None),
            AnonymousSession.expires_at > now,
        )
    )
    return row


def get_or_create_owner(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> OwnerRef:
    """Resolve active anonymous session or create one cleanly on first visit/upload."""
    existing = _resolve_existing_session(request, db, settings)
    if existing is not None:
        if not request.cookies.get(CSRF_COOKIE_NAME):
            response.set_cookie(
                key=CSRF_COOKIE_NAME,
                value=secrets.token_urlsafe(24),
                max_age=settings.session_ttl_seconds,
                httponly=False,
                secure=settings.is_production,
                samesite="lax",
                path="/",
            )
        return OwnerRef(owner_type="anonymous", owner_id=existing.id)

    created = _issue_new_session(db, response, settings)
    return OwnerRef(owner_type="anonymous", owner_id=created.id)


def require_existing_owner(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> OwnerRef:
    """Require an existing valid anonymous session for reading/modifying/downloading resources."""
    existing = _resolve_existing_session(request, db, settings)
    if existing is None:
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_code="SESSION_REQUIRED",
            message="A valid session cookie is required to access this resource.",
        )
    return OwnerRef(owner_type="anonymous", owner_id=existing.id)


def rotate_anonymous_session(
    current_owner_id: UUID,
    response: Response,
    db: Session,
    settings: Settings,
) -> OwnerRef:
    """Revoke current anonymous session and issue a fresh replacement."""
    row = db.get(AnonymousSession, current_owner_id)
    if row is not None and row.revoked_at is None:
        row.revoked_at = datetime.now(UTC)
        db.add(row)
    fresh = _issue_new_session(db, response, settings)
    return OwnerRef(owner_type="anonymous", owner_id=fresh.id)
