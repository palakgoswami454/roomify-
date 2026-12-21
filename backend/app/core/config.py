"""
Central configuration for the Roomify backend.

Everything the recommender needs to know about rooms, styles and furniture
categories lives here, so it can later move into a database without touching
the recommendation logic.
"""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
FURNITURE_DATA_PATH = DATA_DIR / "furniture.json"          # sample catalogue (generated)
REAL_DATA_DIR = DATA_DIR / "real"                          # real products, one CSV per store
REAL_FURNITURE_PATH = DATA_DIR / "furniture_real.json"     # built by scripts/import_catalog.py

# Which products the recommender may use.
#   real   - real products; falls back to samples only for an item type with no real match
#   sample - the generated sample catalogue only
#   both   - everything
CATALOG_MODES = ("real", "sample", "both")

APP_NAME = "Roomify API"
APP_VERSION = "0.1.0"

# Frontend dev servers allowed to call the API directly (Vite also proxies /api).
CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
] + [o.strip() for o in os.environ.get("ROOMIFY_CORS_ORIGINS", "").split(",") if o.strip()]

# Deployed frontends on Render, Vercel or Netlify may call the API directly.
CORS_ORIGIN_REGEX = os.environ.get(
    "ROOMIFY_CORS_REGEX", r"https://[a-z0-9-]+\.(onrender\.com|vercel\.app|netlify\.app)"
)

# --------------------------------------------------------------------------- #
# Validation limits
# --------------------------------------------------------------------------- #
MIN_ROOM_SIDE_CM = 150          # 1.5 m
MAX_ROOM_SIDE_CM = 2000         # 20 m
MIN_BUDGET_INR = 1_000
MAX_BUDGET_INR = 1_00_00_000    # 1 crore

# --------------------------------------------------------------------------- #
# Furniture categories
#   weight   -> share of the budget the category typically deserves
#   max_area -> largest share of the floor a single item may take
#   floor    -> False for items that sit under others (rugs) and never collide
# --------------------------------------------------------------------------- #
CATEGORIES = {
    "sofa":         {"label": "Sofa",           "weight": 30, "max_area": 0.30, "floor": True},
    "armchair":     {"label": "Armchair",       "weight": 10, "max_area": 0.15, "floor": True},
    "coffee_table": {"label": "Coffee table",   "weight": 8,  "max_area": 0.15, "floor": True},
    "tv_unit":      {"label": "TV unit",        "weight": 10, "max_area": 0.15, "floor": True},
    "side_table":   {"label": "Side table",     "weight": 4,  "max_area": 0.08, "floor": True},
    "bed":          {"label": "Bed",            "weight": 35, "max_area": 0.40, "floor": True},
    "wardrobe":     {"label": "Wardrobe",       "weight": 22, "max_area": 0.20, "floor": True},
    "nightstand":   {"label": "Nightstand",     "weight": 5,  "max_area": 0.06, "floor": True},
    "dresser":      {"label": "Dresser",        "weight": 12, "max_area": 0.15, "floor": True},
    "desk":         {"label": "Study desk",     "weight": 20, "max_area": 0.20, "floor": True},
    "office_chair": {"label": "Desk chair",     "weight": 14, "max_area": 0.10, "floor": True},
    "bookshelf":    {"label": "Bookshelf",      "weight": 10, "max_area": 0.12, "floor": True},
    "floor_lamp":   {"label": "Floor lamp",     "weight": 4,  "max_area": 0.05, "floor": True},
    "rug":          {"label": "Rug",            "weight": 8,  "max_area": 0.70, "floor": False},
    "planter":      {"label": "Planter",        "weight": 3,  "max_area": 0.05, "floor": True},
}

# --------------------------------------------------------------------------- #
# Room types: which categories make sense, which are pre-selected,
# and which are essential (never suggested for removal).
# --------------------------------------------------------------------------- #
ROOM_TYPES = {
    "bedroom": {
        "label": "Bedroom",
        "allowed": ["bed", "wardrobe", "nightstand", "dresser", "desk", "office_chair",
                    "armchair", "bookshelf", "floor_lamp", "rug", "planter", "tv_unit"],
        "default": ["bed", "wardrobe", "nightstand", "rug", "floor_lamp"],
        "essential": ["bed"],
    },
    "living_room": {
        "label": "Living room",
        "allowed": ["sofa", "armchair", "coffee_table", "tv_unit", "side_table", "bookshelf",
                    "floor_lamp", "rug", "planter"],
        "default": ["sofa", "coffee_table", "tv_unit", "rug", "floor_lamp"],
        "essential": ["sofa"],
    },
    "study_room": {
        "label": "Study room",
        "allowed": ["desk", "office_chair", "bookshelf", "floor_lamp", "armchair",
                    "side_table", "rug", "planter"],
        "default": ["desk", "office_chair", "bookshelf", "floor_lamp"],
        "essential": ["desk"],
    },
}

# --------------------------------------------------------------------------- #
# Interior styles and how well they mix (0 = clash, 1 = same style).
# --------------------------------------------------------------------------- #
STYLES = {
    "minimalist": {"label": "Minimalist", "palette": ["#F4F1EA", "#D9D4C7", "#9A9A8E", "#2F2F2B"]},
    "japandi":    {"label": "Japandi",    "palette": ["#EDE6DA", "#C8B69A", "#7D7461", "#33302A"]},
    "bohemian":   {"label": "Bohemian",   "palette": ["#F1E3CC", "#D9A25F", "#A4553A", "#3E5B4F"]},
    "modern":     {"label": "Modern",     "palette": ["#EEEEEA", "#B9B4AA", "#5B5F5A", "#1F2220"]},
    "luxury":     {"label": "Luxury",     "palette": ["#F3EDE2", "#C9A96E", "#2F4A3F", "#1C1A17"]},
    "cozy":       {"label": "Cozy",       "palette": ["#F3E9DC", "#D6B996", "#9C6B47", "#4A3B2E"]},
}

STYLE_AFFINITY = {
    "minimalist": {"minimalist": 1.0, "japandi": 0.8, "modern": 0.7, "cozy": 0.4, "luxury": 0.3, "bohemian": 0.1},
    "japandi":    {"japandi": 1.0, "minimalist": 0.8, "cozy": 0.6, "modern": 0.4, "bohemian": 0.3, "luxury": 0.2},
    "bohemian":   {"bohemian": 1.0, "cozy": 0.7, "japandi": 0.3, "luxury": 0.2, "modern": 0.15, "minimalist": 0.1},
    "modern":     {"modern": 1.0, "minimalist": 0.7, "luxury": 0.5, "japandi": 0.4, "cozy": 0.3, "bohemian": 0.15},
    "luxury":     {"luxury": 1.0, "modern": 0.5, "cozy": 0.3, "minimalist": 0.3, "bohemian": 0.2, "japandi": 0.2},
    "cozy":       {"cozy": 1.0, "bohemian": 0.7, "japandi": 0.6, "minimalist": 0.4, "luxury": 0.3, "modern": 0.3},
}

# Items from other styles are only considered when they mix reasonably well.
MIN_STYLE_AFFINITY = 0.4

# Item types that can come in more than one (the value is the most allowed).
MAX_QUANTITY = {
    "nightstand": 2, "armchair": 4, "side_table": 3, "office_chair": 4,
    "floor_lamp": 3, "planter": 4, "bookshelf": 3,
}

# The three plans returned for every brief.
#   spend - share of the budget the plan aims to use
#   cap   - hard limit as a share of the budget (falls back to 1.0 if nothing fits)
#   eager - 0-1, how strongly a piece is rewarded for using its share of the budget
#           (low: cheaper pieces score almost as well; high: spending up to the share pays off)
PLAN_TIERS = [
    {"id": "save", "label": "Save", "spend": 0.55, "cap": 0.7, "eager": 0.15,
     "description": "Spends well under your budget on solid basics."},
    {"id": "balanced", "label": "Balanced", "spend": 0.85, "cap": 1.0, "eager": 0.5,
     "description": "The best mix of style and price for your budget."},
    {"id": "splurge", "label": "Splurge", "spend": 1.0, "cap": 1.0, "eager": 0.9,
     "description": "Uses most of your budget on the strongest pieces."},
]

# How much matching colours and finishes across the room counts (0 = ignore).
COHERENCE_WEIGHT = 0.15

# Furniture (excluding rugs) should leave room to walk around.
MAX_FURNISHED_SHARE = 0.55
