"""Common ownership reference schema supporting anonymous sessions and future users."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class OwnerRef(BaseModel):
    """Unified owner abstraction across anonymous sessions and future user accounts."""

    owner_type: Literal["anonymous", "user"]
    owner_id: UUID
