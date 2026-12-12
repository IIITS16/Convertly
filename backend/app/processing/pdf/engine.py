"""pypdf + Pillow v1 PDF processing engine (merge, split/extract, images-to-PDF)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from PIL import Image, ImageOps, UnidentifiedImageError
from pypdf import PdfReader, PdfWriter
from pypdf.errors import PdfReadError

from app.core.config import get_settings
from app.processing.base import EngineInputFile, EngineResult, ProgressCallback, safe_output_stem
from app.processing.options import parse_page_range
from app.services.job_service import ProcessingValidationError

SUPPORTED_PDF_OPERATIONS = frozenset({"pdf.merge", "pdf.split", "pdf.images_to_pdf"})


class V1PdfEngine:
    """Isolated v1 PDF processor: merge, split/extract, and images-to-PDF."""

    def __init__(self, max_pages: int | None = None, max_pixels: int | None = None) -> None:
        self._max_pages = max_pages
        self._max_pixels = max_pixels

    def _effective_max_pages(self) -> int:
        return self._max_pages if self._max_pages is not None else get_settings().max_pdf_pages

    def _effective_max_pixels(self) -> int:
        return self._max_pixels if self._max_pixels is not None else get_settings().max_image_pixels

    def can_process(self, input_format: str, operation: str, output_format: str) -> bool:
        if output_format != "pdf" or operation not in SUPPORTED_PDF_OPERATIONS:
            return False
        if operation in {"pdf.merge", "pdf.split"}:
            return input_format == "pdf"
        return input_format in {"jpeg", "png", "webp"}

    def validate_options(self, operation: str, options: dict[str, Any]) -> dict[str, Any]:
        _ = operation
        return options

    def process(
        self,
        inputs: list[EngineInputFile],
        output_dir: Path,
        operation: str,
        output_format: str,
        options: dict[str, Any],
        progress_callback: ProgressCallback | None = None,
    ) -> EngineResult:
        _ = (output_format, progress_callback)
        output_dir.mkdir(parents=True, exist_ok=True)
        max_pages = self._effective_max_pages()

        if operation == "pdf.merge":
            return self._merge_pdfs(inputs, output_dir, max_pages)
        if operation == "pdf.split":
            return self._split_pdf(inputs, output_dir, options, max_pages)
        if operation == "pdf.images_to_pdf":
            return self._images_to_pdf(inputs, output_dir, max_pages)
        raise ProcessingValidationError("UNSUPPORTED_OPERATION", "Unsupported PDF operation.")

    def _open_verified_pdf(self, path: Path) -> PdfReader:
        try:
            reader = PdfReader(str(path), strict=False)
        except (PdfReadError, OSError, ValueError) as exc:
            raise ProcessingValidationError(
                "INVALID_PDF",
                "Uploaded PDF file is malformed or unreadable.",
            ) from exc

        if reader.is_encrypted:
            raise ProcessingValidationError(
                "PDF_ENCRYPTED",
                "Password-protected or encrypted PDFs are not supported.",
            )

        try:
            page_count = len(reader.pages)
        except (PdfReadError, OSError, ValueError) as exc:
            raise ProcessingValidationError(
                "INVALID_PDF",
                "Uploaded PDF structure could not be read safely.",
            ) from exc

        if page_count < 1:
            raise ProcessingValidationError("INVALID_PDF", "PDF contains zero pages.")
        return reader

    def _merge_pdfs(
        self, inputs: list[EngineInputFile], output_dir: Path, max_pages: int
    ) -> EngineResult:
        if len(inputs) < 2:
            raise ProcessingValidationError(
                "INVALID_INPUT_COUNT", "At least 2 PDF files are required to merge."
            )

        writer = PdfWriter()
        total_pages = 0
        for item in inputs:
            reader = self._open_verified_pdf(item.path)
            total_pages += len(reader.pages)
            if total_pages > max_pages:
                raise ProcessingValidationError(
                    "PDF_PAGE_LIMIT_EXCEEDED",
                    f"Merged page count exceeds the {max_pages} page limit.",
                )
            for page in reader.pages:
                writer.add_page(page)

        stem = safe_output_stem(inputs[0].original_filename)
        out_path = output_dir / f"{stem}_merged.pdf"
        with out_path.open("wb") as fh:
            writer.write(fh)

        meta = self.inspect_output(out_path, "pdf")
        if meta["page_count"] != total_pages:
            raise ProcessingValidationError(
                "OUTPUT_VALIDATION_FAILED", "Merged PDF page count mismatch."
            )
        return EngineResult(
            output_path=out_path,
            output_filename=out_path.name,
            output_format="pdf",
            mime_type="application/pdf",
            metadata=meta,
        )

    def _split_pdf(
        self,
        inputs: list[EngineInputFile],
        output_dir: Path,
        options: dict[str, Any],
        max_pages: int,
    ) -> EngineResult:
        if len(inputs) != 1:
            raise ProcessingValidationError(
                "INVALID_INPUT_COUNT", "PDF split expects exactly 1 PDF file."
            )
        reader = self._open_verified_pdf(inputs[0].path)
        source_pages = len(reader.pages)
        if source_pages > max_pages:
            raise ProcessingValidationError(
                "PDF_PAGE_LIMIT_EXCEEDED",
                f"Input PDF exceeds the {max_pages} page limit.",
            )

        page_range_raw = str(options.get("page_range", "1"))
        try:
            selected_indexes = parse_page_range(page_range_raw, source_pages)
        except ValueError as exc:
            raise ProcessingValidationError("INVALID_PAGE_RANGE", str(exc)) from exc

        if len(selected_indexes) > max_pages:
            raise ProcessingValidationError(
                "PDF_PAGE_LIMIT_EXCEEDED",
                f"Extracted page count exceeds the {max_pages} page limit.",
            )

        writer = PdfWriter()
        for idx in selected_indexes:
            writer.add_page(reader.pages[idx])

        stem = safe_output_stem(inputs[0].original_filename)
        out_path = output_dir / f"{stem}_extracted.pdf"
        with out_path.open("wb") as fh:
            writer.write(fh)

        meta = self.inspect_output(out_path, "pdf")
        if meta["page_count"] != len(selected_indexes):
            raise ProcessingValidationError(
                "OUTPUT_VALIDATION_FAILED", "Extracted PDF page count mismatch."
            )
        meta["source_page_count"] = source_pages
        meta["extracted_range"] = page_range_raw
        return EngineResult(
            output_path=out_path,
            output_filename=out_path.name,
            output_format="pdf",
            mime_type="application/pdf",
            metadata=meta,
        )

    def _images_to_pdf(
        self, inputs: list[EngineInputFile], output_dir: Path, max_pages: int
    ) -> EngineResult:
        if not inputs:
            raise ProcessingValidationError(
                "INVALID_INPUT_COUNT", "At least 1 image is required to build a PDF."
            )
        if len(inputs) > max_pages:
            raise ProcessingValidationError(
                "PDF_PAGE_LIMIT_EXCEEDED",
                f"Image count exceeds the {max_pages} page limit.",
            )

        max_pixels = self._effective_max_pixels()
        Image.MAX_IMAGE_PIXELS = max_pixels
        pages: list[Image.Image] = []

        try:
            for item in inputs:
                with Image.open(item.path) as opened:
                    opened.verify()
                with Image.open(item.path) as raw_img:
                    if raw_img.width * raw_img.height > max_pixels:
                        raise ProcessingValidationError(
                            "IMAGE_TOO_LARGE_DIMENSIONS",
                            f"Image pixel count exceeds {max_pixels:,} pixel safety limit.",
                        )
                    if bool(getattr(raw_img, "is_animated", False)) and (
                        getattr(raw_img, "n_frames", 1) > 1
                    ):
                        raise ProcessingValidationError(
                            "ANIMATED_IMAGE_UNSUPPORTED_TARGET",
                            "Animated images cannot be placed into a static PDF page.",
                        )
                    oriented = ImageOps.exif_transpose(raw_img) or raw_img.copy()
                    if oriented.mode in {"RGBA", "LA", "PA"} or (
                        oriented.mode == "P" and "transparency" in oriented.info
                    ):
                        rgba = oriented.convert("RGBA")
                        canvas = Image.new("RGB", rgba.size, (255, 255, 255))
                        canvas.paste(rgba, mask=rgba.split()[3])
                        pages.append(canvas)
                    else:
                        pages.append(oriented.convert("RGB"))
        except ProcessingValidationError:
            raise
        except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
            raise ProcessingValidationError(
                "IMAGE_TOO_LARGE_DIMENSIONS",
                "Image dimensions exceed decompression safety limits.",
            ) from exc
        except (UnidentifiedImageError, OSError, ValueError) as exc:
            raise ProcessingValidationError(
                "CORRUPT_OR_UNSUPPORTED_IMAGE",
                "One of the uploaded images could not be decoded safely.",
            ) from exc

        stem = safe_output_stem(inputs[0].original_filename)
        out_path = output_dir / f"{stem}_images.pdf"
        pages[0].save(
            out_path,
            format="PDF",
            save_all=True,
            append_images=pages[1:],
            resolution=150.0,
        )

        meta = self.inspect_output(out_path, "pdf")
        if meta["page_count"] != len(pages):
            raise ProcessingValidationError(
                "OUTPUT_VALIDATION_FAILED", "Generated PDF page count did not match input images."
            )
        return EngineResult(
            output_path=out_path,
            output_filename=out_path.name,
            output_format="pdf",
            mime_type="application/pdf",
            metadata=meta,
        )

    def inspect_output(self, output_path: Path, output_format: str) -> dict[str, Any]:
        _ = output_format
        reader = self._open_verified_pdf(output_path)
        return {"page_count": len(reader.pages), "format": "pdf"}
