"""
Build the real-product catalogue (data/furniture_real.json) from every CSV in
data/real/.

Run from the backend folder:
    python scripts/import_catalog.py

To add products from another store, copy data/real/ikea_in.csv, keep the same
column names, fill in your rows and run this script again. Each row is checked;
problems are listed with their file and line number and that row is skipped.

Columns (blank height_cm is allowed):
    id, name, category, price, width_cm, depth_cm, height_cm, shape (rect/round),
    colour, material, style, retailer, product_url, image_url, price_checked (YYYY-MM)
"""

import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.core.config import CATEGORIES, REAL_DATA_DIR, REAL_FURNITURE_PATH, STYLES  # noqa: E402

REQUIRED = ["id", "name", "category", "price", "width_cm", "depth_cm", "colour", "material",
            "style", "retailer", "product_url", "price_checked"]


def parse_row(row: dict) -> dict:
    missing = [c for c in REQUIRED if not (row.get(c) or "").strip()]
    if missing:
        raise ValueError(f"missing {', '.join(missing)}")
    if row["category"] not in CATEGORIES:
        raise ValueError(f"unknown category '{row['category']}'")
    if row["style"] not in STYLES:
        raise ValueError(f"unknown style '{row['style']}'")
    if not re.fullmatch(r"\d{4}-\d{2}", row["price_checked"].strip()):
        raise ValueError("price_checked must look like 2026-12")
    if not row["product_url"].startswith("https://"):
        raise ValueError("product_url must start with https://")

    price = int(float(row["price"]))
    width, depth = float(row["width_cm"]), float(row["depth_cm"])
    height = float(row["height_cm"]) if (row.get("height_cm") or "").strip() else None
    if price <= 0 or width <= 0 or depth <= 0 or (height is not None and height <= 0):
        raise ValueError("price and sizes must be positive")
    shape = (row.get("shape") or "rect").strip() or "rect"
    if shape not in ("rect", "round"):
        raise ValueError("shape must be rect or round")

    return {
        "id": row["id"].strip(),
        "name": row["name"].strip(),
        "category": row["category"],
        "price": price,
        "width_cm": width,
        "depth_cm": depth,
        "height_cm": height,
        "shape": shape,
        "colour": row["colour"].strip(),
        "material": row["material"].strip(),
        "style": row["style"],
        "image_url": (row.get("image_url") or "").strip() or None,
        "product_url": row["product_url"].strip(),
        "is_sample": False,
        "source": row["retailer"].strip(),
        "price_checked": row["price_checked"].strip(),
    }


def main() -> int:
    files = sorted(REAL_DATA_DIR.glob("*.csv"))
    if not files:
        print(f"No CSV files in {REAL_DATA_DIR}")
        return 1

    products, seen, problems = [], set(), []
    for path in files:
        with path.open(newline="", encoding="utf-8-sig") as handle:
            for line, row in enumerate(csv.DictReader(handle), start=2):
                try:
                    product = parse_row(row)
                    if product["id"] in seen:
                        raise ValueError(f"duplicate id {product['id']}")
                except (ValueError, KeyError) as exc:
                    problems.append(f"{path.name}:{line}: {exc}")
                    continue
                seen.add(product["id"])
                products.append(product)

    REAL_FURNITURE_PATH.write_text(json.dumps(products, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {len(products)} real products from {len(files)} file(s) to {REAL_FURNITURE_PATH.name}")
    for problem in problems:
        print("  skipped", problem)
    return 0


if __name__ == "__main__":
    sys.exit(main())
