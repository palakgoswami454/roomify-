"""
Furniture catalogue access.

Two JSON files are loaded once into memory:
  * data/furniture.json       generated sample products (is_sample = true)
  * data/furniture_real.json  real products built from data/real/*.csv

Later this class can be swapped for a database- or retailer-API-backed
repository with the same methods, and nothing else in the app needs to change.
"""

import json
from functools import lru_cache
from pathlib import Path
from typing import Iterable, List, Optional

from app.core.config import FURNITURE_DATA_PATH, REAL_FURNITURE_PATH
from app.schemas import Product


class CatalogError(RuntimeError):
    """Raised when the furniture dataset cannot be loaded."""


class FurnitureCatalog:
    def __init__(self, products: Iterable[Product]):
        self._products: List[Product] = list(products)
        self._by_id = {p.id: p for p in self._products}

    @staticmethod
    def _load(path: Path, hint: str) -> List[Product]:
        if not path.exists():
            raise CatalogError(f"Furniture dataset not found at {path}. {hint}")
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            return [Product(**item) for item in raw]
        except (json.JSONDecodeError, TypeError, ValueError) as exc:
            raise CatalogError(f"Furniture dataset at {path} is invalid: {exc}") from exc

    @classmethod
    def from_json(cls, *paths: Path) -> "FurnitureCatalog":
        products: List[Product] = []
        for path in paths:
            hint = ("Run `python scripts/import_catalog.py` from the backend folder."
                    if path == REAL_FURNITURE_PATH
                    else "Run `python scripts/generate_dataset.py` from the backend folder.")
            products.extend(cls._load(path, hint))
        return cls(products)

    def all(self) -> List[Product]:
        return list(self._products)

    def get(self, product_id: str) -> Optional[Product]:
        return self._by_id.get(product_id)

    def filter(self, category: Optional[str] = None, style: Optional[str] = None,
               max_price: Optional[int] = None, source: str = "both") -> List[Product]:
        """source: "real", "sample" or "both"."""
        items = self._products
        if source == "real":
            items = [p for p in items if not p.is_sample]
        elif source == "sample":
            items = [p for p in items if p.is_sample]
        if category:
            items = [p for p in items if p.category == category]
        if style:
            items = [p for p in items if p.style == style]
        if max_price is not None:
            items = [p for p in items if p.price <= max_price]
        return list(items)

    def __len__(self) -> int:
        return len(self._products)

    def count(self, source: str) -> int:
        return len(self.filter(source=source))


@lru_cache(maxsize=1)
def get_catalog() -> FurnitureCatalog:
    """Shared catalogue instance (loaded on first use)."""
    return FurnitureCatalog.from_json(FURNITURE_DATA_PATH, REAL_FURNITURE_PATH)
