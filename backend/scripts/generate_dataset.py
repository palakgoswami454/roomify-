"""
Generate the sample furniture catalogue (data/furniture.json).

Run from the backend folder:
    python scripts/generate_dataset.py

The output is deterministic (fixed random seed), so re-running it gives the
same file. Every product is a SAMPLE: names, prices and dimensions are
realistic but invented, and the photos are illustrative stock photography.
Replace this file with a real retailer catalogue later (same fields).
"""

import csv
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import CATEGORIES, FURNITURE_DATA_PATH, STYLES  # noqa: E402

random.seed(42)


def unsplash(photo_id: str) -> str:
    return f"https://images.unsplash.com/photo-{photo_id}?auto=format&fit=crop&w=800&q=80"


# Illustrative photos per category (free Unsplash images, hot-linked).
IMAGES = {
    "sofa": ["1555041469-a586c61ea9bc", "1540574163026-643ea20ade25", "1567016432779-094069958ea5",
             "1493663284031-b7e3aefcae8e"],
    "armchair": ["1567538096630-e0c55bd6374c", "1592078615290-033ee584e267", "1506439773649-6e0eb8cfb237",
                 "1519947486511-46149fa0a254"],
    "coffee_table": ["1533090481720-856c6e3c1fdc", "1586023492125-27b2c045efd7", "1484101403633-562f891dc89a"],
    "tv_unit": ["1593359677879-a4bb92f829d1", "1616486338812-3dadae4b4ace", "1600210492486-724fe5c67fb0"],
    "side_table": ["1503602642458-232111445657", "1499933374294-4584851497cc", "1532372320572-cda25653a26d"],
    "bed": ["1505693416388-ac5ce068fe85", "1522771739844-6a9f6d5f14af", "1540518614846-7eded433c457",
            "1631679706909-1844bbd07221"],
    "wardrobe": ["1558997519-83ea9252edf8", "1595428774223-ef52624120d2", "1617806118233-18e1de247200"],
    "nightstand": ["1532372320572-cda25653a26d", "1615874959474-d609969a20ed", "1505693416388-ac5ce068fe85"],
    "dresser": ["1595428774223-ef52624120d2", "1616627561950-9f746e330187", "1617806118233-18e1de247200"],
    "desk": ["1518455027359-f3f8164ba6bd", "1593062096033-9a26b09da705", "1524758631624-e2822e304c36"],
    "office_chair": ["1580480055273-228ff5388ef8", "1592078615290-033ee584e267", "1505843490538-5133c6c7d0e1"],
    "bookshelf": ["1594620302200-9a762244a156", "1507842217343-583bb7270b66", "1524758631624-e2822e304c36"],
    "floor_lamp": ["1507473885765-e6ed057f782c", "1513506003901-1e6a229e2d15", "1524484485831-a92ffc0de03f"],
    "rug": ["1600166898405-da9535204843", "1484101403633-562f891dc89a", "1586023492125-27b2c045efd7"],
    "planter": ["1485955900006-10f4d324d411", "1463936575829-25148e1db1b8", "1459411552884-841db9b3cc2a"],
}

# (min, max) in cm for width, depth, height and base price range in INR.
SPECS = {
    "sofa":         {"w": (180, 240), "d": (85, 100), "h": (75, 90),   "price": (24000, 70000), "noun": "3-Seater Sofa"},
    "armchair":     {"w": (70, 90),   "d": (75, 90),  "h": (75, 100),  "price": (9000, 30000),  "noun": "Armchair"},
    "coffee_table": {"w": (90, 130),  "d": (50, 70),  "h": (35, 45),   "price": (5500, 24000),  "noun": "Coffee Table"},
    "tv_unit":      {"w": (140, 200), "d": (35, 45),  "h": (45, 60),   "price": (8000, 28000),  "noun": "TV Console"},
    "side_table":   {"w": (40, 55),   "d": (40, 55),  "h": (50, 60),   "price": (2500, 9000),   "noun": "Side Table"},
    "bed":          {"w": (150, 190), "d": (200, 215), "h": (90, 115), "price": (18000, 65000), "noun": "Queen Bed"},
    "wardrobe":     {"w": (100, 180), "d": (55, 62),  "h": (190, 215), "price": (15000, 55000), "noun": "Wardrobe"},
    "nightstand":   {"w": (40, 55),   "d": (35, 45),  "h": (45, 60),   "price": (3000, 11000),  "noun": "Nightstand"},
    "dresser":      {"w": (90, 130),  "d": (45, 50),  "h": (75, 90),   "price": (9000, 30000),  "noun": "Chest of Drawers"},
    "desk":         {"w": (100, 150), "d": (55, 75),  "h": (74, 76),   "price": (6500, 28000),  "noun": "Study Desk"},
    "office_chair": {"w": (60, 70),   "d": (60, 70),  "h": (90, 120),  "price": (5500, 24000),  "noun": "Desk Chair"},
    "bookshelf":    {"w": (60, 120),  "d": (28, 38),  "h": (120, 200), "price": (5000, 22000),  "noun": "Bookshelf"},
    "floor_lamp":   {"w": (30, 45),   "d": (30, 45),  "h": (140, 175), "price": (2500, 11000),  "noun": "Floor Lamp"},
    "rug":          {"w": (120, 200), "d": (170, 290), "h": (1, 2),    "price": (3500, 26000),  "noun": "Rug"},
    "planter":      {"w": (30, 50),   "d": (30, 50),  "h": (60, 150),  "price": (1200, 6000),   "noun": "Planter with Faux Plant"},
}

# Per-style vocabulary so products read like a real catalogue.
STYLE_VOCAB = {
    "minimalist": {
        "names": ["Linea", "Haven", "Plain", "Arc", "Nord", "Frame"],
        "materials": ["White oak veneer", "Powder-coated steel", "Birch plywood", "Lacquered MDF"],
        "colours": ["Chalk white", "Light grey", "Natural oak", "Stone"],
        "price_factor": 0.9,
    },
    "japandi": {
        "names": ["Kaya", "Sora", "Hinoki", "Wabi", "Mori", "Yuki"],
        "materials": ["Solid ash wood", "Natural rattan", "Bamboo", "Oak with paper cord"],
        "colours": ["Natural ash", "Oatmeal", "Charcoal", "Warm sand"],
        "price_factor": 1.05,
    },
    "bohemian": {
        "names": ["Jaipur", "Sundari", "Kilim", "Ravi", "Marwar", "Tara"],
        "materials": ["Mango wood", "Hand-woven cane", "Carved sheesham", "Bone-inlay mango wood"],
        "colours": ["Terracotta", "Mustard", "Indigo", "Rust"],
        "price_factor": 0.8,
    },
    "modern": {
        "names": ["Vector", "Metro", "Axis", "Form", "Quad", "Edge"],
        "materials": ["Engineered wood", "Matte steel", "Tempered glass", "Walnut veneer"],
        "colours": ["Graphite", "Walnut", "Matte black", "Cement grey"],
        "price_factor": 1.0,
    },
    "luxury": {
        "names": ["Regent", "Aurelia", "Maison", "Velour", "Imperial", "Sovereign"],
        "materials": ["Solid sheesham", "Brushed brass", "Marble top", "Lacquered walnut"],
        "colours": ["Emerald", "Champagne gold", "Ivory", "Deep olive"],
        "price_factor": 1.9,
    },
    "cozy": {
        "names": ["Hearth", "Nook", "Cocoa", "Willow", "Fable", "Ember"],
        "materials": ["Solid teak", "Reclaimed pine", "Acacia wood", "Rattan and teak"],
        "colours": ["Cream", "Caramel", "Warm brown", "Moss"],
        "price_factor": 0.95,
    },
}

# Upholstered pieces, rugs and planters need materials that make sense for them.
_UPHOLSTERY = {
    "minimalist": ["Linen blend upholstery", "Cotton twill upholstery"],
    "japandi": ["Cotton-linen upholstery", "Ash frame with linen cushions"],
    "bohemian": ["Block-printed cotton upholstery", "Cane frame with cotton cushions"],
    "modern": ["Performance fabric", "Leatherette"],
    "luxury": ["Italian velvet", "Top-grain leather"],
    "cozy": ["Boucle fabric", "Chunky chenille"],
}
_RUGS = {
    "minimalist": ["Flat-weave wool"], "japandi": ["Hand-woven jute"], "bohemian": ["Hand-knotted kilim cotton"],
    "modern": ["Tufted polypropylene"], "luxury": ["Hand-tufted silk-wool"], "cozy": ["Shaggy wool"],
}
_PLANTERS = {
    "minimalist": ["Matte ceramic"], "japandi": ["Stoneware"], "bohemian": ["Terracotta"],
    "modern": ["Fibre cement"], "luxury": ["Brass-plated metal"], "cozy": ["Woven seagrass basket"],
}
_LAMPS = {
    "minimalist": ["Steel with linen shade"], "japandi": ["Ash wood with rice-paper shade"],
    "bohemian": ["Rattan shade on mango wood"], "modern": ["Matte black metal"],
    "luxury": ["Brushed brass with silk shade"], "cozy": ["Teak with pleated fabric shade"],
}
MATERIAL_OVERRIDES = {
    "sofa": _UPHOLSTERY, "armchair": _UPHOLSTERY, "office_chair": _UPHOLSTERY,
    "rug": _RUGS, "planter": _PLANTERS, "floor_lamp": _LAMPS,
}

# Categories with a second, contrasting variant (one budget, one premium) per style.
TWO_VARIANTS = {"sofa", "bed", "desk", "wardrobe", "rug", "office_chair", "coffee_table", "armchair"}

CATEGORY_CODES = {
    "sofa": "SOF", "armchair": "ARM", "coffee_table": "CTB", "tv_unit": "TVU", "side_table": "SDT",
    "bed": "BED", "wardrobe": "WRD", "nightstand": "NST", "dresser": "DRS", "desk": "DSK",
    "office_chair": "CHR", "bookshelf": "BKS", "floor_lamp": "LMP", "rug": "RUG", "planter": "PLT",
}


def round_price(value: float) -> int:
    """Round to a retail-looking price, e.g. 23,499."""
    return int(round(value / 500.0) * 500) - 1


def round_dim(lo: int, hi: int) -> int:
    value = random.randint(lo, hi)
    return value if hi - lo < 10 else int(round(value / 5.0) * 5)


def make_product(category: str, style: str, tier: str, counter: dict) -> dict:
    spec = SPECS[category]
    vocab = STYLE_VOCAB[style]
    counter[category] = counter.get(category, 0) + 1

    lo, hi = spec["price"]
    if tier == "budget":
        base = random.uniform(lo, lo + (hi - lo) * 0.45)
    elif tier == "premium":
        base = random.uniform(lo + (hi - lo) * 0.55, hi)
    else:
        base = random.uniform(lo, hi)
    price = round_price(base * vocab["price_factor"])

    material = random.choice(MATERIAL_OVERRIDES.get(category, {}).get(style, vocab["materials"]))
    name_root = random.choice(vocab["names"])
    noun = spec["noun"]
    if category == "bed" and tier == "premium":
        noun = "King Bed"
    width = round_dim(*spec["w"])
    if noun == "King Bed":
        width = random.choice([180, 185, 190])

    return {
        "id": f"RMF-{CATEGORY_CODES[category]}-{counter[category]:03d}",
        "name": f"{name_root} {noun}",
        "category": category,
        "price": price,
        "width_cm": width,
        "depth_cm": round_dim(*spec["d"]),
        "height_cm": round_dim(*spec["h"]),
        "colour": random.choice(vocab["colours"]),
        "material": material,
        "style": style,
        "image_url": unsplash(random.choice(IMAGES[category])),
        "product_url": None,
        "is_sample": True,
        "source": "Roomify sample catalogue",
    }


def main() -> None:
    counter: dict = {}
    products = []
    for style in STYLES:
        for category in CATEGORIES:
            if category in TWO_VARIANTS:
                products.append(make_product(category, style, "budget", counter))
                products.append(make_product(category, style, "premium", counter))
            else:
                products.append(make_product(category, style, "standard", counter))

    FURNITURE_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    FURNITURE_DATA_PATH.write_text(json.dumps(products, indent=2, ensure_ascii=False), encoding="utf-8")

    # A CSV copy for browsing in Excel / pandas (the API reads the JSON).
    csv_path = FURNITURE_DATA_PATH.with_suffix(".csv")
    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(products[0].keys()))
        writer.writeheader()
        writer.writerows(products)

    print(f"Wrote {len(products)} sample products to {FURNITURE_DATA_PATH} and {csv_path.name}")


if __name__ == "__main__":
    main()
