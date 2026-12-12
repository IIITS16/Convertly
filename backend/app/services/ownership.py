"""Common ownership validation across anonymous sessions and future user accounts."""

from __future__ import annotations

from typing import Protocol
from uuid import UUID

from fastapi import status

from app.core.errors import AppError
from app.schemas.owner import OwnerRef


class OwnedResource(Protocol):
    """Protocol implemented by ORM entities owned by an OwnerRef."""

    owner_type: str
    owner_id: UUID


def is_owner(resource: OwnedResource, owner: OwnerRef) -> bool:
    """Return True only when owner type and ID strictly match."""
    return resource.owner_type == owner.owner_type and resource.owner_id == owner.owner_id


def require_ownership[TResource: OwnedResource](
    resource: TResource | None, owner: OwnerRef, resource_name: str
) -> TResource:
    """Reject missing or non-owned resources with 404/403 and return narrowed entity."""
    if resource is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="RESOURCE_NOT_FOUND",
            message=f"{resource_name} was not found.",
        )
    if not is_owner(resource, owner):
        raise AppError(
            status_code=status.HTTP_403_FORBIDDEN,
            error_code="FORBIDDEN",
            message=f"You do not have access to this {resource_name.lower()}.",
        )
    return resource
