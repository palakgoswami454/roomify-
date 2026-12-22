"""Request and response models (Pydantic handles validation and error messages)."""

from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.config import (
    CATEGORIES,
    MAX_BUDGET_INR,
    MAX_QUANTITY,
    MAX_ROOM_SIDE_CM,
    MIN_BUDGET_INR,
    MIN_ROOM_SIDE_CM,
    ROOM_TYPES,
    STYLES,
)

RoomType = Literal["bedroom", "living_room", "study_room"]
Style = Literal["minimalist", "japandi", "bohemian", "modern", "luxury", "cozy"]
CatalogMode = Literal["real", "sample", "both"]


class Product(BaseModel):
    id: str
    name: str
    category: str
    price: int
    width_cm: float
    depth_cm: float
    height_cm: Optional[float] = None
    shape: Literal["rect", "round"] = "rect"
    colour: str
    material: str
    style: str
    image_url: Optional[str] = None
    product_url: Optional[str] = None
    is_sample: bool = True
    source: str = "Roomify sample catalogue"
    price_checked: Optional[str] = Field(default=None, description="YYYY-MM when a real price was recorded")


class RecommendedProduct(Product):
    score: float = Field(description="0-1 match score used by the recommender")
    reason: str
    quantity: int = 1


class OwnedItem(BaseModel):
    """Furniture the user already has. It costs nothing but takes floor space."""
    category: str
    width_cm: float = Field(gt=0, le=MAX_ROOM_SIDE_CM)
    depth_cm: float = Field(gt=0, le=MAX_ROOM_SIDE_CM)


class RoomRequest(BaseModel):
    room_type: RoomType
    length_cm: float = Field(ge=MIN_ROOM_SIDE_CM, le=MAX_ROOM_SIDE_CM)
    width_cm: float = Field(ge=MIN_ROOM_SIDE_CM, le=MAX_ROOM_SIDE_CM)
    style: Style
    catalog: CatalogMode = "real"


class RecommendRequest(RoomRequest):
    budget: int = Field(ge=MIN_BUDGET_INR, le=MAX_BUDGET_INR)
    categories: List[str] = Field(min_length=1, max_length=len(CATEGORIES))
    room_palette: Optional[List[str]] = Field(
        default=None, max_length=8, description="Hex colours read from the room photo (#RRGGBB)")
    quantities: Dict[str, int] = Field(default_factory=dict, description="e.g. {'nightstand': 2}")
    owned: List[OwnedItem] = Field(default_factory=list, max_length=20)

    @field_validator("room_palette")
    @classmethod
    def hex_colours(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        if value is None:
            return value
        import re

        bad = [c for c in value if not re.fullmatch(r"#[0-9A-Fa-f]{6}", c)]
        if bad:
            raise ValueError(f"Room colours must look like #A1B2C3 (got {', '.join(bad)})")
        return value or None

    @field_validator("categories")
    @classmethod
    def unique_known_categories(cls, value: List[str]) -> List[str]:
        unknown = [c for c in value if c not in CATEGORIES]
        if unknown:
            raise ValueError(f"Unknown furniture categories: {', '.join(unknown)}")
        # Remove duplicates but keep the user's order.
        return list(dict.fromkeys(value))

    @model_validator(mode="after")
    def categories_fit_room(self):
        allowed = ROOM_TYPES[self.room_type]["allowed"]
        wrong = [c for c in self.categories if c not in allowed]
        if wrong:
            label = ROOM_TYPES[self.room_type]["label"].lower()
            names = ", ".join(CATEGORIES[c]["label"].lower() for c in wrong)
            raise ValueError(f"These items are not offered for a {label}: {names}")
        for category, count in self.quantities.items():
            if category not in self.categories:
                raise ValueError(f"A quantity was given for {category}, which isn't in the list of items")
            limit = MAX_QUANTITY.get(category, 1)
            if not 1 <= count <= limit:
                noun = CATEGORIES[category]["label"].lower()
                raise ValueError(f"Choose between 1 and {limit} of {noun}" if limit > 1
                                 else f"Only one {noun} can be planned")
        both = {o.category for o in self.owned} & set(self.categories)
        if both:
            names = ", ".join(CATEGORIES[c]["label"].lower() for c in both)
            raise ValueError(f"Marked as both needed and already owned: {names}")
        return self

    def quantity(self, category: str) -> int:
        return self.quantities.get(category, 1)


class AlternativesRequest(RoomRequest):
    category: str
    exclude_ids: List[str] = Field(default_factory=list)
    limit: int = Field(default=12, ge=1, le=50)

    @field_validator("category")
    @classmethod
    def known_category(cls, value: str) -> str:
        if value not in CATEGORIES:
            raise ValueError(f"Unknown furniture category: {value}")
        return value


class Suggestion(BaseModel):
    """A one-click fix the frontend can apply when no plan fits."""
    kind: Literal["increase_budget", "remove_categories", "change_style"]
    message: str
    budget: Optional[int] = None
    categories: Optional[List[str]] = None
    style: Optional[str] = None


class CategorySpend(BaseModel):
    category: str
    label: str
    amount: int
    share: float


class Plan(BaseModel):
    id: str
    label: str
    description: str
    items: List[RecommendedProduct]
    total_cost: int
    remaining_budget: int
    utilization: float
    category_breakdown: List[CategorySpend]
    coherence: float = Field(description="0-1: how well colours and finishes go together")


class RecommendResponse(BaseModel):
    feasible: bool
    message: str
    items: List[RecommendedProduct]
    total_cost: int
    budget: int
    remaining_budget: int
    utilization: float
    category_breakdown: List[CategorySpend]
    unavailable_categories: List[str]
    warnings: List[str]
    suggestions: List[Suggestion]
    palette: List[str]
    algorithm: str
    plans: List[Plan] = Field(default_factory=list)
    selected_plan: Optional[str] = None


# Keep the style list in one place for the /meta endpoint.
STYLE_IDS = list(STYLES.keys())


# --------------------------------------------------------------------------- #
# Photo analysis
# --------------------------------------------------------------------------- #
class PhotoRequest(BaseModel):
    image: str = Field(min_length=100, max_length=12_000_000,
                       description="Room photo as a data URL (data:image/jpeg;base64,...)")


class PaletteColour(BaseModel):
    hex: str
    share: float


class PhotoTone(BaseModel):
    lightness: float
    warmth: float
    saturation: float
    summary: str


class ZeroShotResult(BaseModel):
    id: str
    confidence: float
    scores: dict


class DetectedFurniture(BaseModel):
    category: str
    confidence: float
    box: dict


class PhotoAnalysis(BaseModel):
    palette: List[PaletteColour]
    tone: PhotoTone
    ml_available: bool
    room_type: Optional[ZeroShotResult] = None
    style: Optional[ZeroShotResult] = None
    detected: Optional[List[DetectedFurniture]] = None
    message: Optional[str] = None
    models: Optional[dict] = None


# --------------------------------------------------------------------------- #
# AI room render
# --------------------------------------------------------------------------- #
class RenderPiece(BaseModel):
    """One piece of furniture where the floor plan puts it."""
    id: str = Field(min_length=1, max_length=80)
    category: str
    name: str = ""
    colour: str = ""
    material: str = ""
    width_cm: float = Field(gt=0, le=1000)
    depth_cm: float = Field(gt=0, le=1000)
    height_cm: Optional[float] = Field(default=None, gt=0, le=400)
    shape: Literal["rect", "round"] = "rect"
    cx: float
    cy: float
    rotation: int = 0
    owned: bool = False

    @field_validator("category")
    @classmethod
    def _known_category(cls, value):
        if value not in CATEGORIES:
            raise ValueError(f"Unknown category '{value}'.")
        return value


class RenderPrepareRequest(BaseModel):
    style: Style
    room_type: RoomType
    room_length_cm: float = Field(gt=50, le=3000)
    room_width_cm: float = Field(gt=50, le=3000)
    facing_wall: Literal["top", "right", "bottom", "left"] = Field(
        description="The floor-plan wall the photo looks at (the back wall in the photo)")
    pieces: List[RenderPiece] = Field(min_length=1, max_length=30)
    include_owned: bool = Field(default=False, description="Redraw furniture you already own (when clearing the room)")


class RenderScenePiece(BaseModel):
    id: str
    label: str
    prompt: str
    footprint: List[List[float]]
    height_cm: float
    flat: bool


class RenderPrepareResponse(BaseModel):
    room: Dict[str, float]
    pieces: List[RenderScenePiece]
    style_prompt: str
    negative_prompt: str
