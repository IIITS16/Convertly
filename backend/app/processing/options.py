"""Typed option validation models for v1 image and PDF operations."""

from __future__ import annotations

import re
from typing import Any

from fastapi import status
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.core.errors import AppError
from app.processing.registry import PHOTO_SIGNATURE_PRESETS

_HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")
_PAGE_RANGE_RE = re.compile(r"^\d+(-\d+)?(,\s*\d+(-\d+)?)*$")
_PRESET_MAP = {p.id: p for p in PHOTO_SIGNATURE_PRESETS}


class ImageOptions(BaseModel):
    """Validated options for image.convert, image.compress, image.target_size, image.preset."""

    model_config = ConfigDict(extra="forbid")

    quality: int = Field(default=82, ge=1, le=100)
    width: int | None = Field(default=None, ge=1, le=10_000)
    height: int | None = Field(default=None, ge=1, le=10_000)
    scale_percent: int | None = Field(default=None, ge=1, le=200)
    preserve_metadata: bool = Field(default=False)
    lossless: bool = Field(default=False)
    background_color: str = Field(default="#FFFFFF")
    target_kb: int | None = Field(default=None, ge=10, le=15_000)
    allow_downscale: bool = Field(default=True)
    preset_id: str | None = Field(default=None)

    @field_validator("background_color")
    @classmethod
    def validate_hex_color(cls, value: str) -> str:
        if not _HEX_COLOR_RE.match(value):
            raise ValueError("background_color must be a 6-digit hex color like #FFFFFF")
        return value.upper()

    @field_validator("preset_id")
    @classmethod
    def validate_preset(cls, value: str | None) -> str | None:
        if value is not None and value not in _PRESET_MAP:
            raise ValueError("Unknown preset_id")
        return value


class PdfSplitOptions(BaseModel):
    """Validated options for pdf.split page-range extraction."""

    model_config = ConfigDict(extra="forbid")

    page_range: str = Field(min_length=1, max_length=200)

    @field_validator("page_range")
    @classmethod
    def validate_page_range(cls, value: str) -> str:
        cleaned = value.strip()
        if not _PAGE_RANGE_RE.match(cleaned):
            raise ValueError("page_range must look like '1-3,5'")
        return cleaned


class EmptyOptions(BaseModel):
    """Strict empty options model for operations without parameters."""

    model_config = ConfigDict(extra="forbid")


def parse_page_range(page_range: str, total_pages: int) -> list[int]:
    """Convert 1-based page range string ('1-3,5') into 0-based page indexes."""
    if total_pages < 1:
        raise ValueError("PDF has no pages.")
    indexes: list[int] = []
    for part in page_range.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            start_s, end_s = token.split("-", 1)
            start_p, end_p = int(start_s), int(end_s)
            if start_p < 1 or end_p < start_p or end_p > total_pages:
                raise ValueError(
                    f"Page range '{token}' is out of bounds for {total_pages}-page PDF."
                )
            indexes.extend(range(start_p - 1, end_p))
        else:
            page_num = int(token)
            if page_num < 1 or page_num > total_pages:
                raise ValueError(f"Page '{page_num}' is out of bounds for {total_pages}-page PDF.")
            indexes.append(page_num - 1)
    if not indexes:
        raise ValueError("No valid pages specified.")
    if len(indexes) > total_pages * 2:
        raise ValueError("Too many extracted pages requested.")
    return indexes


def validate_operation_options(operation: str, raw_options: dict[str, Any]) -> dict[str, Any]:
    """Validate and normalize options strictly against the operation's typed model."""
    try:
        if operation in {"image.convert", "image.compress"}:
            return ImageOptions.model_validate(raw_options).model_dump(exclude_none=True)
        if operation == "image.target_size":
            opts = ImageOptions.model_validate(raw_options)
            if opts.target_kb is None:
                opts.target_kb = 200
            return opts.model_dump(exclude_none=True)
        if operation == "image.preset":
            opts = ImageOptions.model_validate(raw_options)
            preset = _PRESET_MAP[opts.preset_id or "passport_photo_35x45"]
            if opts.width is None:
                opts.width = preset.width
            if opts.height is None:
                opts.height = preset.height
            if opts.target_kb is None:
                opts.target_kb = preset.target_kb
            opts.preset_id = preset.id
            return opts.model_dump(exclude_none=True)
        if operation == "pdf.split":
            return PdfSplitOptions.model_validate(raw_options).model_dump()
        if operation in {"pdf.merge", "pdf.images_to_pdf"}:
            return EmptyOptions.model_validate(raw_options).model_dump()
    except ValidationError as exc:
        raise AppError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            error_code="INVALID_OPTIONS",
            message="Provided processing options are invalid.",
            details={"errors": [{"loc": e.get("loc"), "msg": e.get("msg")} for e in exc.errors()]},
        ) from exc

    raise AppError(
        status_code=status.HTTP_400_BAD_REQUEST,
        error_code="UNSUPPORTED_OPERATION",
        message="Operation is not supported.",
    )
