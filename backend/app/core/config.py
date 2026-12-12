"""Application configuration loaded strictly from environment variables."""

from __future__ import annotations

from functools import lru_cache

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed FileForge settings shared by API and background workers."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = Field(default="development")
    app_secret_key: str = Field(min_length=16)
    cors_allowed_origins: str = Field(default="http://localhost:3000")
    trusted_origins: str = Field(default="http://localhost:3000")

    database_url: str
    redis_url: str
    celery_broker_url: str
    celery_result_backend: str

    s3_endpoint_url: str
    s3_public_endpoint_url: str = Field(default="http://localhost:8333")
    s3_access_key: str
    s3_secret_key: str
    s3_bucket: str = Field(default="fileforge-private")
    s3_region: str = Field(default="us-east-1")

    max_image_upload_bytes: int = Field(default=20_971_520, ge=1024)
    max_pdf_upload_bytes: int = Field(default=52_428_800, ge=1024)
    max_image_pixels: int = Field(default=40_000_000, ge=1000)
    max_pdf_pages: int = Field(default=200, ge=1)
    max_batch_files: int = Field(default=10, ge=1, le=50)
    job_timeout_seconds: int = Field(default=120, ge=10, le=3600)
    file_retention_seconds: int = Field(default=3600, ge=60)
    celery_worker_concurrency: int = Field(default=2, ge=1, le=16)

    session_cookie_name: str = Field(default="fileforge_session")
    session_ttl_seconds: int = Field(default=86_400, ge=300)
    rate_limit_upload_per_minute: int = Field(default=20, ge=1)
    rate_limit_job_per_minute: int = Field(default=30, ge=1)

    @field_validator("app_env")
    @classmethod
    def validate_app_env(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in {"development", "test", "staging", "production"}:
            raise ValueError("APP_ENV must be development, test, staging, or production")
        return normalized

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_allowed_origins.split(",") if o.strip()]

    @property
    def trusted_origins_list(self) -> list[str]:
        return [o.strip() for o in self.trusted_origins.split(",") if o.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()  # type: ignore[call-arg]
