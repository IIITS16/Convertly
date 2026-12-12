"""Typed schemas for /api/v1/capabilities derived from the processing registry."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel


class OptionSpecSchema(BaseModel):
    """Descriptor for an operation option exposed to clients."""

    name: str
    type: str
    required: bool = False
    default: Any = None
    min_value: int | float | None = None
    max_value: int | float | None = None
    choices: list[str] | None = None
    description: str


class PresetSchema(BaseModel):
    """Editable photo or signature preset exported by the registry."""

    id: str
    label: str
    width: int
    height: int
    target_kb: int
    output_format: str
    description: str


class OperationCapabilitySchema(BaseModel):
    """Single registry entry defining a supported or staged file operation."""

    id: str
    category: str
    label: str
    description: str
    input_formats: list[str]
    output_formats: list[str]
    engine: str
    lossy: bool
    preview_supported: bool
    supports_batch: bool
    min_files: int
    max_files: int
    max_input_bytes: int
    enabled: bool
    options: list[OptionSpecSchema]
    presets: list[PresetSchema] = []


class CapabilitiesResponse(BaseModel):
    """Response payload for GET /api/v1/capabilities."""

    version: str
    retention_seconds: int
    limits: dict[str, int]
    operations: list[OperationCapabilitySchema]
