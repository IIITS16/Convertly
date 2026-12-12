"""Application error hierarchy and safe public API error handling."""

from __future__ import annotations

from typing import Any
from uuid import uuid4

import structlog
from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.schemas.errors import ErrorDetail, ErrorResponse

logger = structlog.get_logger(__name__)


class AppError(Exception):
    """Base application exception carrying safe public codes and messages."""

    def __init__(
        self,
        *,
        status_code: int,
        error_code: str,
        message: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.message = message
        self.details = details


class InvalidStateTransitionError(AppError):
    """Raised when a job state transition violates the backend state machine."""

    def __init__(self, current_status: str, target_status: str) -> None:
        super().__init__(
            status_code=status.HTTP_409_CONFLICT,
            error_code="INVALID_JOB_STATE_TRANSITION",
            message=f"Cannot transition job from {current_status} to {target_status}.",
        )


def _request_id(request: Request) -> str:
    rid = getattr(request.state, "request_id", None)
    return str(rid) if rid else str(uuid4())


def register_exception_handlers(app: FastAPI) -> None:
    """Attach safe JSON exception handlers that never leak internals or traces."""

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        rid = _request_id(request)
        payload = ErrorResponse(
            error=ErrorDetail(
                code=exc.error_code,
                message=exc.message,
                request_id=rid,
                details=exc.details,
            )
        )
        return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        rid = _request_id(request)
        safe_fields = [
            {"field": ".".join(str(part) for part in err.get("loc", [])), "msg": err.get("msg", "")}
            for err in exc.errors()
        ]
        payload = ErrorResponse(
            error=ErrorDetail(
                code="VALIDATION_ERROR",
                message="Request validation failed.",
                request_id=rid,
                details={"fields": safe_fields},
            )
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content=payload.model_dump(),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        rid = _request_id(request)
        logger.exception("unhandled_api_exception", request_id=rid, exc_type=type(exc).__name__)
        payload = ErrorResponse(
            error=ErrorDetail(
                code="INTERNAL_ERROR",
                message="An internal error occurred while processing the request.",
                request_id=rid,
            )
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=payload.model_dump(),
        )
