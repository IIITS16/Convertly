"""Capabilities endpoint exposing the backend compatibility registry."""

from __future__ import annotations

from fastapi import APIRouter

from app.core.config import get_settings
from app.processing.registry import build_capabilities_response
from app.schemas.capabilities import CapabilitiesResponse

router = APIRouter(tags=["capabilities"])


@router.get("/capabilities", response_model=CapabilitiesResponse)
def get_capabilities() -> CapabilitiesResponse:
    """Return registry-driven v1 operations, formats, presets, and upload limits."""
    return build_capabilities_response(get_settings())
