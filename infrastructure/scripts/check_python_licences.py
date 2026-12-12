"""CI licence gate for Python dependencies in FileForge."""

from __future__ import annotations

import json
import subprocess
import sys

DISALLOWED_PACKAGES = {
    "pymupdf",
    "fitz",
    "ghostscript",
    "img2pdf",
    "pyvips",
}

DISALLOWED_LICENSE_SUBSTRINGS = (
    "agpl",
    "gpl-3",
    "gpl-2",
    "gnu general public license",
    "gnu affero",
    "sspl",
)

# Runtime packages explicitly tracked with documented LGPL-3.0 notices in docs/LICENCES.md.
REVIEWED_EXCEPTIONS = {
    "psycopg",
    "psycopg-binary",
}


def main() -> int:
    raw = subprocess.check_output(
        [sys.executable, "-m", "piplicenses", "--format=json"],
        text=True,
    )
    entries = json.loads(raw)

    violations: list[str] = []
    for entry in entries:
        name = str(entry.get("Name", "")).lower()
        lic = str(entry.get("License", "")).lower()
        if name in DISALLOWED_PACKAGES:
            violations.append(f"Disallowed package installed: {entry.get('Name')} ({entry.get('License')})")
        if name in REVIEWED_EXCEPTIONS:
            continue
        for bad in DISALLOWED_LICENSE_SUBSTRINGS:
            if bad in lic and "lgpl" not in lic:
                violations.append(f"Disallowed copyleft licence on {entry.get('Name')}: {entry.get('License')}")

    if violations:
        for item in violations:
            print(f"ERROR: {item}", file=sys.stderr)
        return 1

    print(f"Python licence check passed across {len(entries)} installed packages.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
