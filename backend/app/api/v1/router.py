"""Versioned /api/v1 router."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import capabilities

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(capabilities.router)
