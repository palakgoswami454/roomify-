"""
Recommender factory. Swap the returned class to change the algorithm app-wide,
e.g. a future `ClipRecommender` or `OrToolsRecommender`.
"""

from functools import lru_cache

from app.services.catalog import get_catalog
from app.services.recommender.base import BaseRecommender
from app.services.recommender.rule_based import RuleBasedRecommender


@lru_cache(maxsize=1)
def get_recommender() -> BaseRecommender:
    return RuleBasedRecommender(get_catalog())


__all__ = ["BaseRecommender", "RuleBasedRecommender", "get_recommender"]
