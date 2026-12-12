"""Phase 6 tests: Pillow Image Studio conversion pairs, transparency, target KB, limits."""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image

from app.processing.base import EngineInputFile
from app.processing.images.engine import PillowImageEngine
from app.services.job_service import ProcessingValidationError

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"


@pytest.mark.parametrize(
    ("src_name", "src_fmt"),
    [
        ("sample_photo.jpg", "jpeg"),
        ("sample_transparent.png", "png"),
        ("sample_photo.webp", "webp"),
    ],
)
@pytest.mark.parametrize("out_fmt", ["jpeg", "png", "webp"])
def test_all_advertised_image_conversion_pairs_produce_readable_outputs(
    tmp_path: Path, src_name: str, src_fmt: str, out_fmt: str
) -> None:
    engine = PillowImageEngine(max_pixels=40_000_000)
    src_path = FIXTURES_DIR / src_name
    out_dir = tmp_path / f"{src_fmt}_to_{out_fmt}"
    out_dir.mkdir()

    result = engine.process(
        [
            EngineInputFile(
                path=src_path,
                original_filename=src_name,
                detected_format=src_fmt,
                size_bytes=src_path.stat().st_size,
            )
        ],
        out_dir,
        "image.convert",
        out_fmt,
        {"quality": 80, "background_color": "#FFFFFF"},
    )

    assert result.output_path.exists()
    assert result.output_path.stat().st_size > 0
    with Image.open(result.output_path) as out_img:
        out_img.verify()
    with Image.open(result.output_path) as out_read:
        if out_fmt == "jpeg":
            assert out_read.mode == "RGB"
        elif src_fmt == "png" and out_fmt in {"png", "webp"}:
            # Transparency preserved across PNG/WebP
            assert out_read.mode == "RGBA"
            pixel = out_read.getpixel((2, 2))
            assert isinstance(pixel, tuple) and pixel[3] == 0


def test_resize_metadata_strip_and_preserve(tmp_path: Path) -> None:
    engine = PillowImageEngine(max_pixels=40_000_000)
    src_path = tmp_path / "exif_src.jpg"
    img = Image.new("RGB", (400, 200), (40, 120, 200))
    exif = Image.Exif()
    exif[0x010F] = "FileForgeTestCam"
    img.save(src_path, format="JPEG", quality=95, exif=exif.tobytes())

    # Default strips metadata and resizes proportionally
    stripped = engine.process(
        [EngineInputFile(src_path, "exif_src.jpg", "jpeg", src_path.stat().st_size)],
        tmp_path,
        "image.convert",
        "jpeg",
        {"width": 200, "preserve_metadata": False, "quality": 85},
    )
    with Image.open(stripped.output_path) as check:
        assert check.size == (200, 100)
        assert not check.getexif()

    # Preserves metadata when explicitly requested
    keep_dir = tmp_path / "keep"
    keep_dir.mkdir()
    preserved = engine.process(
        [EngineInputFile(src_path, "exif_src.jpg", "jpeg", src_path.stat().st_size)],
        keep_dir,
        "image.convert",
        "jpeg",
        {"scale_percent": 50, "preserve_metadata": True, "quality": 85},
    )
    with Image.open(preserved.output_path) as check2:
        assert check2.size == (200, 100)
        assert check2.getexif().get(0x010F) == "FileForgeTestCam"


def test_target_size_compression_and_honest_unreachable_reporting(tmp_path: Path) -> None:
    engine = PillowImageEngine(max_pixels=40_000_000)
    src_path = FIXTURES_DIR / "sample_photo.jpg"
    src_size = src_path.stat().st_size

    # Achievable target under source size
    target_kb = max(10, (src_size // 2) // 1024)
    out_dir_ok = tmp_path / "target_ok"
    out_dir_ok.mkdir()
    ok_res = engine.process(
        [EngineInputFile(src_path, "sample_photo.jpg", "jpeg", src_size)],
        out_dir_ok,
        "image.target_size",
        "jpeg",
        {"target_kb": target_kb, "allow_downscale": True},
    )
    assert ok_res.metadata["target_reached"] is True
    assert ok_res.output_path.stat().st_size <= target_kb * 1024

    # Preset test with fixed dimensions and tight target without downscaling
    preset_dir = tmp_path / "preset"
    preset_dir.mkdir()
    preset_res = engine.process(
        [EngineInputFile(src_path, "sample_photo.jpg", "jpeg", src_size)],
        preset_dir,
        "image.preset",
        "jpeg",
        {"preset_id": "signature_scan", "width": 300, "height": 120, "target_kb": 15},
    )
    with Image.open(preset_res.output_path) as pimg:
        assert pimg.size == (300, 120)
    assert "target_reached" in preset_res.metadata

    # Unreachable target without downscale reports target_reached=False honestly
    impossible_dir = tmp_path / "impossible"
    impossible_dir.mkdir()
    huge_noisy = tmp_path / "noisy.png"
    raw_bytes = bytearray(1800 * 1800 * 3)
    for i in range(0, len(raw_bytes), 3):
        raw_bytes[i] = (i * 73) % 256
        raw_bytes[i + 1] = (i * 139 + 17) % 256
        raw_bytes[i + 2] = ((i >> 3) * 197) % 256
    big = Image.frombytes("RGB", (1800, 1800), bytes(raw_bytes))
    big.save(huge_noisy, format="PNG")

    unmet = engine.process(
        [EngineInputFile(huge_noisy, "noisy.png", "png", huge_noisy.stat().st_size)],
        impossible_dir,
        "image.target_size",
        "jpeg",
        {"target_kb": 10, "allow_downscale": False},
    )
    assert unmet.metadata["target_reached"] is False
    assert unmet.output_path.stat().st_size > 10 * 1024


def test_animated_malformed_and_oversized_pixel_limits(tmp_path: Path) -> None:
    # 1. Animated WebP preserves animation to WebP and refuses silent frame drop to JPEG
    engine = PillowImageEngine(max_pixels=40_000_000)
    anim_src = FIXTURES_DIR / "sample_animated.webp"
    anim_dir = tmp_path / "anim_ok"
    anim_dir.mkdir()
    anim_res = engine.process(
        [EngineInputFile(anim_src, "anim.webp", "webp", anim_src.stat().st_size)],
        anim_dir,
        "image.convert",
        "webp",
        {"quality": 80},
    )
    assert anim_res.metadata["animated"] is True
    assert anim_res.metadata["frames"] == 2
    with Image.open(anim_res.output_path) as check_anim:
        assert getattr(check_anim, "n_frames", 1) == 2

    with pytest.raises(ProcessingValidationError) as anim_err:
        engine.process(
            [EngineInputFile(anim_src, "anim.webp", "webp", anim_src.stat().st_size)],
            tmp_path,
            "image.convert",
            "jpeg",
            {"quality": 80},
        )
    assert anim_err.value.error_code == "ANIMATED_IMAGE_UNSUPPORTED_TARGET"

    # 2. Malformed image fails safely
    bad_file = tmp_path / "corrupt.png"
    bad_file.write_bytes(b"\x89PNG\r\n\x1a\nCORRUPT_DATA")
    with pytest.raises(ProcessingValidationError) as bad_err:
        engine.process(
            [EngineInputFile(bad_file, "corrupt.png", "png", bad_file.stat().st_size)],
            tmp_path,
            "image.convert",
            "jpeg",
            {},
        )
    assert bad_err.value.error_code == "CORRUPT_OR_UNSUPPORTED_IMAGE"

    # 3. Decompression-bomb / oversized pixel count rejected
    tiny_cap_engine = PillowImageEngine(max_pixels=10_000)
    photo_src = FIXTURES_DIR / "sample_photo.jpg"
    with pytest.raises(ProcessingValidationError) as bomb_err:
        tiny_cap_engine.process(
            [EngineInputFile(photo_src, "sample_photo.jpg", "jpeg", photo_src.stat().st_size)],
            tmp_path,
            "image.convert",
            "webp",
            {},
        )
    assert bomb_err.value.error_code == "IMAGE_TOO_LARGE_DIMENSIONS"
