"""Shared internal interface and sanitized environment helpers for processing engines."""

from __future__ import annotations

import os
import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

ProgressCallback = Callable[[str, int | None], None]


@dataclass(frozen=True)
class EngineInputFile:
    """Quarantined local input file handed to a processing engine."""

    path: Path
    original_filename: str
    detected_format: str
    size_bytes: int


@dataclass(frozen=True)
class EngineResult:
    """Validated output produced inside the isolated job working directory."""

    output_path: Path
    output_filename: str
    output_format: str
    mime_type: str
    metadata: dict[str, Any]


class ProcessingEngine(Protocol):
    """Common contract implemented by every FileForge processing engine."""

    def can_process(self, input_format: str, operation: str, output_format: str) -> bool:
        """Return True if this engine handles the requested conversion."""

    def validate_options(self, operation: str, options: dict[str, Any]) -> dict[str, Any]:
        """Validate and normalize typed operation options."""

    def process(
        self,
        inputs: list[EngineInputFile],
        output_dir: Path,
        operation: str,
        output_format: str,
        options: dict[str, Any],
        progress_callback: ProgressCallback | None = None,
    ) -> EngineResult:
        """Transform inputs into a verified output inside output_dir."""

    def inspect_output(self, output_path: Path, output_format: str) -> dict[str, Any]:
        """Verify generated output readability and return factual metadata."""


def build_sanitized_subprocess_env() -> dict[str, str]:
    """Return a minimal environment containing zero DB, Redis, S3, or app secrets."""
    safe_env: dict[str, str] = {
        "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
        "LANG": "C.UTF-8",
        "LC_ALL": "C.UTF-8",
    }
    if "TMPDIR" in os.environ:
        safe_env["TMPDIR"] = os.environ["TMPDIR"]
    return safe_env


def safe_output_stem(filename: str) -> str:
    """Return a clean stem for generated output filenames."""
    stem = Path(filename).stem
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._-")
    return (cleaned or "fileforge_output")[:120]
