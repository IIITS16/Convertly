"""Pillow-based image conversion, resizing, compression, preset, and target-size engine."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import get_settings
from app.processing.base import EngineInputFile, EngineResult, ProgressCallback, safe_output_stem
from app.services.job_service import ProcessingValidationError

SUPPORTED_IMAGE_FORMATS = frozenset({"jpeg", "png", "webp"})
SUPPORTED_IMAGE_OPERATIONS = frozenset(
    {"image.convert", "image.compress", "image.target_size", "image.preset"}
)
_PILLOW_FMT = {"jpeg": "JPEG", "png": "PNG", "webp": "WEBP"}
_MIME_BY_FMT = {"jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}


def _parse_hex_rgb(hex_color: str) -> tuple[int, int, int]:
    clean = hex_color.lstrip("#")
    return (int(clean[0:2], 16), int(clean[2:4], 16), int(clean[4:6], 16))


def _has_transparency(img: Image.Image) -> bool:
    if img.mode in {"RGBA", "LA", "PA"}:
        return True
    return img.mode == "P" and "transparency" in img.info


def _prepare_for_format(
    img: Image.Image, output_format: str, bg_rgb: tuple[int, int, int]
) -> Image.Image:
    if output_format == "jpeg":
        if _has_transparency(img) or img.mode not in {"RGB", "L"}:
            rgba = img.convert("RGBA")
            canvas = Image.new("RGB", rgba.size, bg_rgb)
            canvas.paste(rgba, mask=rgba.split()[3])
            return canvas
        return img.convert("RGB") if img.mode != "RGB" else img
    if _has_transparency(img):
        return img.convert("RGBA") if img.mode != "RGBA" else img
    return img.convert("RGB") if img.mode not in {"RGB", "RGBA", "L"} else img


def _compute_target_dimensions(
    src_w: int,
    src_h: int,
    width: int | None,
    height: int | None,
    scale_percent: int | None,
) -> tuple[int, int]:
    if width is not None and height is not None:
        return width, height
    if width is not None:
        ratio = width / src_w
        return width, max(1, round(src_h * ratio))
    if height is not None:
        ratio = height / src_h
        return max(1, round(src_w * ratio)), height
    if scale_percent is not None and scale_percent != 100:
        factor = scale_percent / 100.0
        return max(1, round(src_w * factor)), max(1, round(src_h * factor))
    return src_w, src_h


def _encode_to_bytes(
    img: Image.Image,
    output_format: str,
    *,
    quality: int,
    lossless: bool,
    icc_profile: bytes | None,
    exif_bytes: bytes | None,
) -> bytes:
    buf = io.BytesIO()
    fmt = _PILLOW_FMT[output_format]
    save_kwargs: dict[str, Any] = {}
    if icc_profile:
        save_kwargs["icc_profile"] = icc_profile
    if exif_bytes and output_format in {"jpeg", "webp"}:
        save_kwargs["exif"] = exif_bytes

    if output_format == "jpeg":
        save_kwargs.update({"quality": quality, "optimize": True, "progressive": True})
    elif output_format == "webp":
        save_kwargs.update({"quality": quality, "lossless": lossless, "method": 4})
    elif output_format == "png":
        save_kwargs.update({"optimize": True, "compress_level": 9})

    img.save(buf, format=fmt, **save_kwargs)
    return buf.getvalue()


class PillowImageEngine:
    """Isolated Pillow processing engine enforcing pixel caps and honest output checks."""

    def __init__(self, max_pixels: int | None = None) -> None:
        self._max_pixels = max_pixels

    def _effective_max_pixels(self) -> int:
        if self._max_pixels is not None:
            return self._max_pixels
        return get_settings().max_image_pixels

    def can_process(self, input_format: str, operation: str, output_format: str) -> bool:
        if operation in {"image.target_size", "image.preset"} and output_format == "png":
            return False
        return (
            input_format in SUPPORTED_IMAGE_FORMATS
            and operation in SUPPORTED_IMAGE_OPERATIONS
            and output_format in SUPPORTED_IMAGE_FORMATS
        )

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
        _ = progress_callback
        if len(inputs) != 1:
            raise ProcessingValidationError("INVALID_INPUT_COUNT", "Expected 1 input image.")

        src = inputs[0]
        max_pixels = self._effective_max_pixels()
        Image.MAX_IMAGE_PIXELS = max_pixels

        try:
            with Image.open(src.path) as opened:
                opened.verify()
            with Image.open(src.path) as raw_img:
                width_px, height_px = raw_img.size
                if width_px * height_px > max_pixels:
                    raise ProcessingValidationError(
                        "IMAGE_TOO_LARGE_DIMENSIONS",
                        f"Image pixel count exceeds the {max_pixels:,} pixel safety limit.",
                    )

                n_frames = getattr(raw_img, "n_frames", 1)
                is_animated = bool(getattr(raw_img, "is_animated", False)) and n_frames > 1
                if is_animated:
                    if output_format != "webp":
                        raise ProcessingValidationError(
                            "ANIMATED_IMAGE_UNSUPPORTED_TARGET",
                            "Animated images can only preserve animation as WebP; "
                            "static JPEG/PNG conversion is disabled to avoid dropping frames.",
                        )
                    return self._process_animated_webp(raw_img, src, output_dir, options)

                preserve_meta = bool(options.get("preserve_metadata", False))
                icc = raw_img.info.get("icc_profile") if preserve_meta else None
                exif_bytes = raw_img.info.get("exif") if preserve_meta else None

                img = ImageOps.exif_transpose(raw_img)
                if img is None:
                    img = raw_img.copy()

                bg_rgb = _parse_hex_rgb(str(options.get("background_color", "#FFFFFF")))
                target_w = options.get("width")
                target_h = options.get("height")
                scale_pct = options.get("scale_percent")

                if operation == "image.preset" and target_w and target_h:
                    prepared = _prepare_for_format(img, output_format, bg_rgb)
                    fill_color: tuple[int, ...] = (
                        (*bg_rgb, 255) if prepared.mode == "RGBA" else bg_rgb
                    )
                    resized = ImageOps.pad(
                        prepared,
                        (int(target_w), int(target_h)),
                        method=Image.Resampling.LANCZOS,
                        color=fill_color if prepared.mode in {"RGB", "RGBA"} else 255,
                    )
                else:
                    new_w, new_h = _compute_target_dimensions(
                        img.width, img.height, target_w, target_h, scale_pct
                    )
                    if new_w * new_h > max_pixels:
                        raise ProcessingValidationError(
                            "IMAGE_TOO_LARGE_DIMENSIONS",
                            f"Target dimensions exceed {max_pixels:,} pixel safety limit.",
                        )
                    working = (
                        img.resize((new_w, new_h), Image.Resampling.LANCZOS)
                        if (new_w, new_h) != img.size
                        else img
                    )
                    resized = _prepare_for_format(working, output_format, bg_rgb)

                quality = int(options.get("quality", 82))
                lossless = bool(options.get("lossless", False)) and output_format == "webp"

                extra_meta: dict[str, Any] = {
                    "metadata_preserved": preserve_meta,
                    "had_alpha": _has_transparency(raw_img),
                    "animated": False,
                }

                if operation in {"image.target_size", "image.preset"} and output_format in {
                    "jpeg",
                    "webp",
                }:
                    target_kb = int(options.get("target_kb", 200))
                    allow_downscale = bool(options.get("allow_downscale", True))
                    if operation == "image.preset":
                        # Presets hold fixed requested dimensions; adjust quality first.
                        allow_downscale = False
                    out_bytes, chosen_q, reached = self._compress_to_target(
                        resized,
                        output_format,
                        target_bytes=target_kb * 1024,
                        allow_downscale=allow_downscale,
                        icc_profile=icc,
                        exif_bytes=exif_bytes,
                    )
                    extra_meta["target_kb"] = target_kb
                    extra_meta["target_reached"] = reached
                    extra_meta["chosen_quality"] = chosen_q
                else:
                    out_bytes = _encode_to_bytes(
                        resized,
                        output_format,
                        quality=quality,
                        lossless=lossless,
                        icc_profile=icc,
                        exif_bytes=exif_bytes,
                    )
                    extra_meta["quality"] = quality

                stem = safe_output_stem(src.original_filename)
                output_dir.mkdir(parents=True, exist_ok=True)
                out_path = output_dir / f"{stem}.{output_format}"
                out_path.write_bytes(out_bytes)

                verified_meta = self.inspect_output(out_path, output_format)
                verified_meta.update(extra_meta)
                return EngineResult(
                    output_path=out_path,
                    output_filename=out_path.name,
                    output_format=output_format,
                    mime_type=_MIME_BY_FMT[output_format],
                    metadata=verified_meta,
                )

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
                "Uploaded image could not be decoded safely.",
            ) from exc

    def _process_animated_webp(
        self,
        raw_img: Image.Image,
        src: EngineInputFile,
        output_dir: Path,
        options: dict[str, Any],
    ) -> EngineResult:
        frames: list[Image.Image] = []
        durations: list[int] = []
        n_frames = getattr(raw_img, "n_frames", 1)
        for idx in range(n_frames):
            raw_img.seek(idx)
            frame = raw_img.convert("RGBA")
            frames.append(frame)
            durations.append(int(raw_img.info.get("duration", 100)))

        stem = safe_output_stem(src.original_filename)
        out_path = output_dir / f"{stem}.webp"
        quality = int(options.get("quality", 80))
        frames[0].save(
            out_path,
            format="WEBP",
            save_all=True,
            append_images=frames[1:],
            duration=durations,
            loop=int(raw_img.info.get("loop", 0)),
            quality=quality,
        )
        meta = self.inspect_output(out_path, "webp")
        meta["animated"] = True
        meta["frames"] = n_frames
        return EngineResult(
            output_path=out_path,
            output_filename=out_path.name,
            output_format="webp",
            mime_type="image/webp",
            metadata=meta,
        )

    def _compress_to_target(
        self,
        base_img: Image.Image,
        output_format: str,
        *,
        target_bytes: int,
        allow_downscale: bool,
        icc_profile: bytes | None,
        exif_bytes: bytes | None,
    ) -> tuple[bytes, int, bool]:
        scale_steps = (1.0, 0.85, 0.72, 0.60, 0.48, 0.38, 0.28) if allow_downscale else (1.0,)
        best_bytes: bytes | None = None
        best_q = 15

        for scale in scale_steps:
            candidate_img = base_img
            if scale < 1.0:
                new_w = max(64, round(base_img.width * scale))
                new_h = max(64, round(base_img.height * scale))
                candidate_img = base_img.resize((new_w, new_h), Image.Resampling.LANCZOS)

            low, high = 15, 95
            local_best: bytes | None = None
            local_q = low
            while low <= high:
                mid = (low + high) // 2
                encoded = _encode_to_bytes(
                    candidate_img,
                    output_format,
                    quality=mid,
                    lossless=False,
                    icc_profile=icc_profile,
                    exif_bytes=exif_bytes,
                )
                if len(encoded) <= target_bytes:
                    local_best = encoded
                    local_q = mid
                    low = mid + 1
                else:
                    high = mid - 1

            if local_best is not None:
                return local_best, local_q, True

            min_encoded = _encode_to_bytes(
                candidate_img,
                output_format,
                quality=15,
                lossless=False,
                icc_profile=icc_profile,
                exif_bytes=exif_bytes,
            )
            if best_bytes is None or len(min_encoded) < len(best_bytes):
                best_bytes = min_encoded
                best_q = 15

        if best_bytes is None:
            raise ProcessingValidationError(
                "PROCESSING_FAILED", "Target-size compression could not encode image."
            )
        return best_bytes, best_q, False

    def inspect_output(self, output_path: Path, output_format: str) -> dict[str, Any]:
        with Image.open(output_path) as check_img:
            check_img.verify()
        with Image.open(output_path) as read_img:
            expected_fmt = _PILLOW_FMT[output_format]
            if (read_img.format or "").upper() != expected_fmt:
                raise ProcessingValidationError(
                    "OUTPUT_VALIDATION_FAILED",
                    "Generated image format did not match target format.",
                )
            return {
                "width": read_img.width,
                "height": read_img.height,
                "format": output_format,
                "mode": read_img.mode,
            }
