"""Pydantic request and response schemas for asynchronous jobs and batches."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class CreateJobRequest(BaseModel):
    """Request body for POST /api/v1/jobs."""

    operation: str = Field(min_length=1, max_length=64)
    input_file_ids: list[UUID] = Field(min_length=1, max_length=20)
    output_format: str = Field(min_length=1, max_length=16)
    options: dict[str, Any] = Field(default_factory=dict)
    batch_id: UUID | None = None


class CreateBatchJobsRequest(BaseModel):
    """Request body for POST /api/v1/jobs/batch."""

    operation: str = Field(min_length=1, max_length=64)
    input_file_ids: list[UUID] = Field(min_length=1, max_length=20)
    output_format: str = Field(min_length=1, max_length=16)
    options: dict[str, Any] = Field(default_factory=dict)


class JobOutputResponse(BaseModel):
    """Completed output file metadata returned inside JobResponse."""

    id: UUID
    filename: str
    mime_type: str
    size_bytes: int
    checksum_sha256: str
    metadata: dict[str, Any]
    created_at: datetime
    expires_at: datetime


class JobResponse(BaseModel):
    """Full safe status payload for GET /api/v1/jobs/{id}."""

    id: UUID
    batch_id: UUID | None
    input_file_id: UUID
    operation: str
    input_format: str
    output_format: str
    status: str
    progress_stage: str
    progress_percent: int | None
    error_code: str | None
    error_message: str | None
    processing_duration_ms: int | None
    input_filename: str
    input_size_bytes: int
    input_total_size_bytes: int
    options: dict[str, Any]
    outputs: list[JobOutputResponse]
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    expires_at: datetime


class BatchJobsResponse(BaseModel):
    """Batch container status response."""

    batch_id: UUID
    jobs: list[JobResponse]
