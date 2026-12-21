"""
The recommender interface.

Any future recommender (CLIP embeddings, a learned ranking model, OR-Tools)
only needs to implement these two methods to plug into the API.
"""

from abc import ABC, abstractmethod
from typing import List

from app.schemas import AlternativesRequest, Product, RecommendRequest, RecommendResponse


class BaseRecommender(ABC):
    name: str = "base"

    @abstractmethod
    def recommend(self, request: RecommendRequest) -> RecommendResponse:
        """Build a full room plan within budget."""

    @abstractmethod
    def alternatives(self, request: AlternativesRequest) -> List[Product]:
        """Other products the user could swap into one category."""
