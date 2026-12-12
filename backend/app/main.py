"""Minimal Phase 1 FastAPI entrypoint (expanded in Phase 2)."""

from fastapi import FastAPI

app = FastAPI(title="FileForge API", version="0.1.0")


@app.get("/health/live")
def health_live() -> dict[str, str]:
    """Process liveness probe."""
    return {"status": "ok"}
