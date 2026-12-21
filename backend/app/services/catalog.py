"""
Furniture catalogue access.

Today the catalogue is a JSON file loaded once into memory. Later this class
can be swapped for a database- or retailer-API-backed repository with the same
methods, and nothing else in the app needs to change.
"""

import json
from functools import lru_cache
from pathlib import Path
from typing import Iterable, List, Optional

from app.core.config import FURNITURE_DATA_PATH
from app.schemas import Product


class CatalogError(RuntimeError):
    """Raised when the furniture dataset cannot be loaded."""


class FurnitureCatalog:
    def __init__(self, products: Iterable[Product]):
        self._products: List[Product] = list(products)
        self._by_id = {p.id: p for p in self._products}

    @classmethod
    def from_json(cls, path: Path) -> "FurnitureCatalog":
        if not path.exists():
            raise CatalogError(
                f"Furniture dataset not found at {path}. "
                "Run `python scripts/generate_dataset.py` from the backend folder."
            )
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            return cls(Product(**item) for item in raw)
        except (json.JSONDecodeError, TypeError, ValueError) as exc:
            raise CatalogError(f"Furniture dataset at {path} is invalid: {exc}") from exc

    def all(self) -> List[Product]:
        return list(self._products)

    def get(self, product_id: str) -> Optional[Product]:
        return self._by_id.get(product_id)

    def filter(self, category: Optional[str] = None, style: Optional[str] = None,
               max_price: Optional[int] = None) -> List[Product]:
        items = self._products
        if category:
            items = [p for p in items if p.category == category]
        if style:
            items = [p for p in items if p.style == style]
        if max_price is not None:
            items = [p for p in items if p.price <= max_price]
        return list(items)

    def __len__(self) -> int:
        return len(self._products)


@lru_cache(maxsize=1)
def get_catalog() -> FurnitureCatalog:
    """Shared catalogue instance (loaded on first use)."""
    return FurnitureCatalog.from_json(FURNITURE_DATA_PATH)
