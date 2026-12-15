"""Future reviewer contract. No inference or scoring implementation."""
from dataclasses import dataclass
from typing import Literal, Protocol


@dataclass(frozen=True)
class Evidence:
    category: str
    asset_hash: str
    views: tuple[bytes, ...]
    standard_version: str


@dataclass(frozen=True)
class Review:
    observations: tuple[str, ...]
    calibration_version: str
    status: Literal["review_required"] = "review_required"


class VisualReviewer(Protocol):
    def review(self, submission: Evidence, approved: tuple[Evidence, ...],
               rejected: tuple[Evidence, ...]) -> Review: ...
