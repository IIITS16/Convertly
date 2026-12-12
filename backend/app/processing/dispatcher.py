"""Resolver mapping registry operations to active processing engines."""

from __future__ import annotations

from app.processing.base import ProcessingEngine
from app.processing.images.engine import PillowImageEngine
from app.processing.pdf.engine import V1PdfEngine

_ENGINES: list[ProcessingEngine] = [PillowImageEngine(), V1PdfEngine()]


def register_engine(engine: ProcessingEngine) -> None:
    """Register a verified processing engine instance."""
    if engine not in _ENGINES:
        _ENGINES.append(engine)


def resolve_engine(
    input_format: str,
    operation: str,
    output_format: str,
) -> ProcessingEngine | None:
    """Return the first registered engine capable of running the operation."""
    for engine in _ENGINES:
        if engine.can_process(input_format, operation, output_format):
            return engine
    return None
