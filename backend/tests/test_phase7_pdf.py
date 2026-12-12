"""Phase 7 tests: PDF merge, split/extract, images-to-PDF, encryption & page limits."""

from __future__ import annotations

from pathlib import Path

import pytest
from pypdf import PdfReader

from app.processing.base import EngineInputFile
from app.processing.pdf.engine import V1PdfEngine
from app.services.job_service import ProcessingValidationError

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"


def test_pdf_merge_preserves_order_and_page_counts(tmp_path: Path) -> None:
    engine = V1PdfEngine(max_pages=200)
    p1 = FIXTURES_DIR / "sample_one_page.pdf"
    p3 = FIXTURES_DIR / "sample_three_pages.pdf"

    res = engine.process(
        [
            EngineInputFile(p1, "one.pdf", "pdf", p1.stat().st_size),
            EngineInputFile(p3, "three.pdf", "pdf", p3.stat().st_size),
        ],
        tmp_path,
        "pdf.merge",
        "pdf",
        {},
    )
    assert res.output_path.exists()
    assert res.metadata["page_count"] == 4

    reader = PdfReader(str(res.output_path))
    assert len(reader.pages) == 4
    # First page came from sample_one_page (300x400), second from sample_three_pages[0] (200x300)
    assert int(round(float(reader.pages[0].mediabox.width))) == 300
    assert int(round(float(reader.pages[1].mediabox.width))) == 200
    assert int(round(float(reader.pages[2].mediabox.width))) == 250


def test_pdf_split_extracts_exact_pages_and_rejects_out_of_bounds(tmp_path: Path) -> None:
    engine = V1PdfEngine(max_pages=200)
    p3 = FIXTURES_DIR / "sample_three_pages.pdf"

    res = engine.process(
        [EngineInputFile(p3, "three.pdf", "pdf", p3.stat().st_size)],
        tmp_path,
        "pdf.split",
        "pdf",
        {"page_range": "3,1-2"},
    )
    reader = PdfReader(str(res.output_path))
    assert len(reader.pages) == 3
    # Page 3 (width 300) came first, then page 1 (200), then page 2 (250)
    widths = [int(round(float(page.mediabox.width))) for page in reader.pages]
    assert widths == [300, 200, 250]

    with pytest.raises(ProcessingValidationError) as oob:
        engine.process(
            [EngineInputFile(p3, "three.pdf", "pdf", p3.stat().st_size)],
            tmp_path,
            "pdf.split",
            "pdf",
            {"page_range": "1-5"},
        )
    assert oob.value.error_code == "INVALID_PAGE_RANGE"


def test_images_to_pdf_handles_jpeg_transparent_png_and_webp(tmp_path: Path) -> None:
    engine = V1PdfEngine(max_pages=200)
    jpg = FIXTURES_DIR / "sample_photo.jpg"
    png = FIXTURES_DIR / "sample_transparent.png"
    webp = FIXTURES_DIR / "sample_photo.webp"

    res = engine.process(
        [
            EngineInputFile(jpg, "a.jpg", "jpeg", jpg.stat().st_size),
            EngineInputFile(png, "b.png", "png", png.stat().st_size),
            EngineInputFile(webp, "c.webp", "webp", webp.stat().st_size),
        ],
        tmp_path,
        "pdf.images_to_pdf",
        "pdf",
        {},
    )
    assert res.output_path.exists()
    assert res.metadata["page_count"] == 3
    reader = PdfReader(str(res.output_path))
    assert len(reader.pages) == 3


def test_encrypted_malformed_and_page_limit_rejections(tmp_path: Path) -> None:
    engine = V1PdfEngine(max_pages=200)
    enc = FIXTURES_DIR / "sample_encrypted.pdf"
    p1 = FIXTURES_DIR / "sample_one_page.pdf"

    # Encrypted PDF must never be silently bypassed
    with pytest.raises(ProcessingValidationError) as enc_err:
        engine.process(
            [
                EngineInputFile(p1, "one.pdf", "pdf", p1.stat().st_size),
                EngineInputFile(enc, "enc.pdf", "pdf", enc.stat().st_size),
            ],
            tmp_path,
            "pdf.merge",
            "pdf",
            {},
        )
    assert enc_err.value.error_code == "PDF_ENCRYPTED"

    # Malformed PDF rejected cleanly
    bad_pdf = tmp_path / "broken.pdf"
    bad_pdf.write_bytes(b"%PDF-1.7\nNOT_A_VALID_XREF_OR_TRAILER")
    with pytest.raises(ProcessingValidationError) as bad_err:
        engine.process(
            [EngineInputFile(bad_pdf, "broken.pdf", "pdf", bad_pdf.stat().st_size)],
            tmp_path,
            "pdf.split",
            "pdf",
            {"page_range": "1"},
        )
    assert bad_err.value.error_code == "INVALID_PDF"

    # Page cap enforced
    tight_engine = V1PdfEngine(max_pages=2)
    p3 = FIXTURES_DIR / "sample_three_pages.pdf"
    with pytest.raises(ProcessingValidationError) as cap_err:
        tight_engine.process(
            [EngineInputFile(p3, "three.pdf", "pdf", p3.stat().st_size)],
            tmp_path,
            "pdf.split",
            "pdf",
            {"page_range": "1-2"},
        )
    assert cap_err.value.error_code == "PDF_PAGE_LIMIT_EXCEEDED"
