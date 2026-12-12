"""S3-compatible storage adapter targeting SeaweedFS locally and S3 in production."""

from __future__ import annotations

from collections.abc import Iterator
from functools import lru_cache
from pathlib import Path
from typing import Any

import boto3
from botocore.config import Config as BotoConfig
from botocore.exceptions import ClientError

from app.core.config import Settings, get_settings


class S3StorageBackend:
    """Concrete S3 storage backend for private SeaweedFS and compatible buckets."""

    def __init__(self, settings: Settings) -> None:
        self._bucket = settings.s3_bucket
        self._client: Any = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint_url,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            region_name=settings.s3_region,
            config=BotoConfig(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                connect_timeout=5,
                read_timeout=30,
                retries={"max_attempts": 2},
            ),
        )
        self._public_client: Any = boto3.client(
            "s3",
            endpoint_url=settings.s3_public_endpoint_url,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            region_name=settings.s3_region,
            config=BotoConfig(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
            ),
        )

    def ensure_bucket(self) -> None:
        try:
            self._client.head_bucket(Bucket=self._bucket)
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code", ""))
            if code in {"404", "NoSuchBucket", "NotFound"}:
                try:
                    self._client.create_bucket(Bucket=self._bucket)
                except ClientError as create_exc:
                    create_code = str(create_exc.response.get("Error", {}).get("Code", ""))
                    if create_code not in {"BucketAlreadyOwnedByYou", "BucketAlreadyExists"}:
                        raise
            else:
                raise

    def put_file(self, key: str, source_path: Path, content_type: str) -> None:
        self.ensure_bucket()
        with source_path.open("rb") as fh:
            self._client.upload_fileobj(
                fh,
                self._bucket,
                key,
                ExtraArgs={"ContentType": content_type},
            )

    def download_file(self, key: str, dest_path: Path) -> None:
        with dest_path.open("wb") as fh:
            self._client.download_fileobj(self._bucket, key, fh)

    def iter_object_chunks(self, key: str, chunk_size: int = 65536) -> Iterator[bytes]:
        resp = self._client.get_object(Bucket=self._bucket, Key=key)
        body = resp["Body"]
        try:
            while True:
                chunk = body.read(chunk_size)
                if not chunk:
                    break
                yield chunk
        finally:
            body.close()

    def object_exists(self, key: str) -> bool:
        try:
            self._client.head_object(Bucket=self._bucket, Key=key)
            return True
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code", ""))
            if code in {"404", "NoSuchKey", "NotFound"}:
                return False
            raise

    def delete_object(self, key: str) -> bool:
        self._client.delete_object(Bucket=self._bucket, Key=key)
        return not self.object_exists(key)

    def create_presigned_upload_url(
        self, key: str, content_type: str, expires_seconds: int = 300
    ) -> str:
        self.ensure_bucket()
        url: str = self._public_client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self._bucket,
                "Key": key,
                "ContentType": content_type,
            },
            ExpiresIn=expires_seconds,
        )
        return url


@lru_cache(maxsize=1)
def get_storage_backend() -> S3StorageBackend:
    """Return cached S3 storage backend bound to configured endpoint."""
    return S3StorageBackend(get_settings())
