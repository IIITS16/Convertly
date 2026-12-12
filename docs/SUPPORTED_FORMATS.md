# FileForge — Supported Formats & Operations Matrix

> **Policy:** The frontend and API derive all available operations exclusively from the backend compatibility registry (`backend/app/processing/registry.py`). No operation may be advertised until automated tests pass with real fixture files.

## V1 Planned Capability Matrix

| Category | Operation | Supported Inputs | Supported Outputs | Engine | Status |
| --- | --- | --- | --- | --- | --- |
| Images | Convert / Resize / Quality Compress (`image.convert`, `image.compress`) | JPEG, PNG, WebP | JPEG, PNG, WebP | Pillow `13.0.0` | **Enabled & Verified (Phase 6)** |
| Images | Target-Size Compression & Photo/Signature Presets (`image.target_size`, `image.preset`) | JPEG, PNG, WebP | JPEG, WebP | Pillow `13.0.0` | **Enabled & Verified (Phase 6)** |
| Images | Batch Convert / Optimize | JPEG, PNG, WebP | JPEG, PNG, WebP | Pillow `13.0.0` | **Enabled & Verified (Phase 6)** |
| PDF | Merge PDFs (`pdf.merge`) | PDF | PDF | pypdf `7.3.1` | **Enabled & Verified (Phase 7)** |
| PDF | Split / Extract Page Ranges (`pdf.split`) | PDF | PDF | pypdf `7.3.1` | **Enabled & Verified (Phase 7)** |
| PDF | Images-to-PDF (`pdf.images_to_pdf`) | JPEG, PNG, WebP | PDF | Pillow `13.0.0` + pypdf `7.3.1` | **Enabled & Verified (Phase 7)** |

## Deferred Post-V1 (Not Advertised in V1)
- Office Documents (DOCX/PPTX/XLSX/TXT -> PDF via LibreOffice)
- Audio & Video (FFmpeg / ffprobe)
- PDF page rendering (`pypdfium2`), rotate, reorder, optimization
- AVIF & HEIC (subject to codec and licensing review)
