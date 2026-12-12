"""Backend compatibility registry driving API validation and UI capabilities."""

from __future__ import annotations

from dataclasses import dataclass, field

from app.core.config import Settings
from app.schemas.capabilities import (
    CapabilitiesResponse,
    OperationCapabilitySchema,
    OptionSpecSchema,
    PresetSchema,
)


@dataclass(frozen=True)
class OperationSpec:
    """Authoritative specification for a single supported FileForge operation."""

    id: str
    category: str
    label: str
    description: str
    input_formats: tuple[str, ...]
    output_formats: tuple[str, ...]
    engine: str
    lossy: bool
    preview_supported: bool
    supports_batch: bool
    min_files: int
    max_files: int
    limit_kind: str  # "image" or "pdf"
    enabled: bool
    options: tuple[OptionSpecSchema, ...] = field(default_factory=tuple)
    presets: tuple[PresetSchema, ...] = field(default_factory=tuple)


PHOTO_SIGNATURE_PRESETS: tuple[PresetSchema, ...] = (
    PresetSchema(
        id="passport_photo_35x45",
        label="Passport Photo (413x531, <=200 KB)",
        width=413,
        height=531,
        target_kb=200,
        output_format="jpeg",
        description="Standard 35x45mm aspect photo at ~300 DPI targeted under 200 KB.",
    ),
    PresetSchema(
        id="application_photo_square",
        label="Profile / Form Photo (600x600, <=100 KB)",
        width=600,
        height=600,
        target_kb=100,
        output_format="jpeg",
        description="Square ID/application portrait sized to 600x600 px under 100 KB.",
    ),
    PresetSchema(
        id="signature_scan",
        label="Digital Signature (300x120, <=50 KB)",
        width=300,
        height=120,
        target_kb=50,
        output_format="jpeg",
        description="Compact signature crop dimension and <=50 KB web form preset.",
    ),
)

_COMMON_IMAGE_OPTIONS: tuple[OptionSpecSchema, ...] = (
    OptionSpecSchema(
        name="quality",
        type="integer",
        default=82,
        min_value=1,
        max_value=100,
        description="Encoder quality for lossy JPEG/WebP outputs (1-100).",
    ),
    OptionSpecSchema(
        name="width",
        type="integer",
        min_value=1,
        max_value=10000,
        description="Target width in pixels (aspect ratio preserved if height omitted).",
    ),
    OptionSpecSchema(
        name="height",
        type="integer",
        min_value=1,
        max_value=10000,
        description="Target height in pixels (aspect ratio preserved if width omitted).",
    ),
    OptionSpecSchema(
        name="scale_percent",
        type="integer",
        min_value=1,
        max_value=200,
        description="Percentage resize (1-200%). Ignored if width or height is set.",
    ),
    OptionSpecSchema(
        name="preserve_metadata",
        type="boolean",
        default=False,
        description="Preserve safe EXIF orientation/ICC profile instead of stripping metadata.",
    ),
    OptionSpecSchema(
        name="lossless",
        type="boolean",
        default=False,
        description="Use lossless encoding when outputting WebP.",
    ),
    OptionSpecSchema(
        name="background_color",
        type="string",
        default="#FFFFFF",
        description="Hex background color used when flattening transparency for JPEG output.",
    ),
)

OPERATIONS: tuple[OperationSpec, ...] = (
    OperationSpec(
        id="image.convert",
        category="image",
        label="Image Converter & Optimizer",
        description=(
            "Convert between JPEG, PNG, and WebP with optional resize, quality, "
            "and metadata controls."
        ),
        input_formats=("jpeg", "png", "webp"),
        output_formats=("jpeg", "png", "webp"),
        engine="pillow",
        lossy=True,
        preview_supported=True,
        supports_batch=True,
        min_files=1,
        max_files=10,
        limit_kind="image",
        enabled=False,  # Enabled in Phase 6 after Pillow engine & tests pass
        options=_COMMON_IMAGE_OPTIONS,
    ),
    OperationSpec(
        id="image.compress",
        category="image",
        label="Image Compressor",
        description="Reduce image file size with honest quality control and size comparison.",
        input_formats=("jpeg", "png", "webp"),
        output_formats=("jpeg", "png", "webp"),
        engine="pillow",
        lossy=True,
        preview_supported=True,
        supports_batch=True,
        min_files=1,
        max_files=10,
        limit_kind="image",
        enabled=False,
        options=_COMMON_IMAGE_OPTIONS,
    ),
    OperationSpec(
        id="image.target_size",
        category="image",
        label="Target-Size Image Compressor",
        description=(
            "Search quality and scale settings to fit under a target KB size, "
            "reporting honestly if unreachable."
        ),
        input_formats=("jpeg", "png", "webp"),
        output_formats=("jpeg", "webp"),
        engine="pillow",
        lossy=True,
        preview_supported=True,
        supports_batch=True,
        min_files=1,
        max_files=10,
        limit_kind="image",
        enabled=False,
        options=(
            OptionSpecSchema(
                name="target_kb",
                type="integer",
                required=True,
                default=200,
                min_value=10,
                max_value=15000,
                description="Desired maximum output size in kilobytes (KB).",
            ),
            OptionSpecSchema(
                name="allow_downscale",
                type="boolean",
                default=True,
                description=(
                    "Allow gentle dimension downscaling if minimum quality alone exceeds target_kb."
                ),
            ),
            *_COMMON_IMAGE_OPTIONS,
        ),
    ),
    OperationSpec(
        id="image.preset",
        category="image",
        label="Photo & Signature Presets",
        description=(
            "Resize and compress ID photos or signatures with editable dimensions "
            "and target KB limits."
        ),
        input_formats=("jpeg", "png", "webp"),
        output_formats=("jpeg", "webp"),
        engine="pillow",
        lossy=True,
        preview_supported=True,
        supports_batch=False,
        min_files=1,
        max_files=1,
        limit_kind="image",
        enabled=False,
        options=(
            OptionSpecSchema(
                name="preset_id",
                type="string",
                default="passport_photo_35x45",
                choices=[p.id for p in PHOTO_SIGNATURE_PRESETS],
                description="Preset baseline whose width, height, and target_kb can be customized.",
            ),
            OptionSpecSchema(
                name="target_kb",
                type="integer",
                default=200,
                min_value=10,
                max_value=5000,
                description="Editable target file size in KB.",
            ),
            *_COMMON_IMAGE_OPTIONS,
        ),
        presets=PHOTO_SIGNATURE_PRESETS,
    ),
    OperationSpec(
        id="pdf.merge",
        category="pdf",
        label="Merge PDFs",
        description="Combine multiple PDFs in selected order into a single validated PDF document.",
        input_formats=("pdf",),
        output_formats=("pdf",),
        engine="pypdf",
        lossy=False,
        preview_supported=False,
        supports_batch=False,
        min_files=2,
        max_files=10,
        limit_kind="pdf",
        enabled=False,  # Enabled in Phase 7 after pypdf engine & tests pass
        options=(),
    ),
    OperationSpec(
        id="pdf.split",
        category="pdf",
        label="Split / Extract PDF Pages",
        description="Extract a specific page range or page list (e.g., 1-3,5) into a new PDF.",
        input_formats=("pdf",),
        output_formats=("pdf",),
        engine="pypdf",
        lossy=False,
        preview_supported=False,
        supports_batch=False,
        min_files=1,
        max_files=1,
        limit_kind="pdf",
        enabled=False,
        options=(
            OptionSpecSchema(
                name="page_range",
                type="string",
                required=True,
                default="1",
                description="1-based page numbers/ranges separated by commas, e.g. '1-3,5'.",
            ),
        ),
    ),
    OperationSpec(
        id="pdf.images_to_pdf",
        category="pdf",
        label="Images to PDF",
        description="Convert one or more JPEG, PNG, or WebP images into a multi-page PDF document.",
        input_formats=("jpeg", "png", "webp"),
        output_formats=("pdf",),
        engine="pillow+pypdf",
        lossy=False,
        preview_supported=False,
        supports_batch=False,
        min_files=1,
        max_files=10,
        limit_kind="image",
        enabled=False,
        options=(),
    ),
)

OPERATIONS_BY_ID: dict[str, OperationSpec] = {op.id: op for op in OPERATIONS}


def get_operation_spec(operation_id: str) -> OperationSpec | None:
    """Return registry entry for operation_id if defined."""
    return OPERATIONS_BY_ID.get(operation_id)


def is_conversion_supported(
    operation_id: str,
    input_format: str,
    output_format: str,
    *,
    require_enabled: bool = True,
) -> bool:
    """Return True if the registry explicitly supports this operation and format pair."""
    spec = get_operation_spec(operation_id)
    if spec is None:
        return False
    if require_enabled and not spec.enabled:
        return False
    return input_format in spec.input_formats and output_format in spec.output_formats


def max_bytes_for_spec(spec: OperationSpec, settings: Settings) -> int:
    """Return operation-specific max input size in bytes."""
    if spec.limit_kind == "pdf":
        return settings.max_pdf_upload_bytes
    return settings.max_image_upload_bytes


def build_capabilities_response(settings: Settings) -> CapabilitiesResponse:
    """Serialize the conversion compatibility registry with configured limits."""
    items = [
        OperationCapabilitySchema(
            id=op.id,
            category=op.category,
            label=op.label,
            description=op.description,
            input_formats=list(op.input_formats),
            output_formats=list(op.output_formats),
            engine=op.engine,
            lossy=op.lossy,
            preview_supported=op.preview_supported,
            supports_batch=op.supports_batch,
            min_files=op.min_files,
            max_files=min(op.max_files, settings.max_batch_files)
            if op.max_files > 1
            else op.max_files,
            max_input_bytes=max_bytes_for_spec(op, settings),
            enabled=op.enabled,
            options=list(op.options),
            presets=list(op.presets),
        )
        for op in OPERATIONS
    ]
    return CapabilitiesResponse(
        version="v1",
        retention_seconds=settings.file_retention_seconds,
        limits={
            "max_image_upload_bytes": settings.max_image_upload_bytes,
            "max_pdf_upload_bytes": settings.max_pdf_upload_bytes,
            "max_image_pixels": settings.max_image_pixels,
            "max_pdf_pages": settings.max_pdf_pages,
            "max_batch_files": settings.max_batch_files,
        },
        operations=items,
    )
