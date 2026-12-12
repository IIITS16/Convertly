"""Standard public API error response schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel


class ErrorDetail(BaseModel):
    """Structured error payload returned for all failed API calls."""

    code: str
    message: str
    request_id: str
    details: dict[str, Any] | None = None


class ErrorResponse(BaseModel):
    """Envelope matching FileForge API error contract."""

    error: ErrorDetail
