"""HTTP routes. Thin layer: validate input, call a service, return JSON."""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.config import CATEGORIES, ROOM_TYPES, STYLES
from app.schemas import (AlternativesRequest, PhotoAnalysis, PhotoRequest, Product, RecommendRequest,
                         RecommendResponse)
from app.services.catalog import FurnitureCatalog, get_catalog
from app.services.recommender import BaseRecommender, get_recommender
from app.services.vision import analyze_photo, decode_data_url
from app.services.vision.service import PhotoError

router = APIRouter(prefix="/api")


@router.get("/health")
def health(catalog: FurnitureCatalog = Depends(get_catalog)):
    return {"status": "ok", "products": len(catalog),
            "real_products": catalog.count("real"), "sample_products": catalog.count("sample")}


@router.get("/meta")
def meta():
    """Rooms, styles and categories the API understands."""
    return {
        "room_types": [{"id": k, **v} for k, v in ROOM_TYPES.items()],
        "styles": [{"id": k, **v} for k, v in STYLES.items()],
        "categories": [{"id": k, "label": v["label"]} for k, v in CATEGORIES.items()],
    }


@router.get("/products", response_model=List[Product])
def list_products(
    category: Optional[str] = Query(default=None),
    style: Optional[str] = Query(default=None),
    max_price: Optional[int] = Query(default=None, ge=0),
    source: str = Query(default="both", pattern="^(real|sample|both)$"),
    catalog: FurnitureCatalog = Depends(get_catalog),
):
    if category and category not in CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Unknown category '{category}'.")
    if style and style not in STYLES:
        raise HTTPException(status_code=400, detail=f"Unknown style '{style}'.")
    return catalog.filter(category=category, style=style, max_price=max_price, source=source)


@router.get("/products/{product_id}", response_model=Product)
def get_product(product_id: str, catalog: FurnitureCatalog = Depends(get_catalog)):
    product = catalog.get(product_id)
    if product is None:
        raise HTTPException(status_code=404, detail=f"No product with id '{product_id}'.")
    return product


@router.post("/recommend", response_model=RecommendResponse)
def recommend(request: RecommendRequest, recommender: BaseRecommender = Depends(get_recommender)):
    return recommender.recommend(request)


@router.post("/alternatives", response_model=List[Product])
def alternatives(request: AlternativesRequest, recommender: BaseRecommender = Depends(get_recommender)):
    return recommender.alternatives(request)


@router.post("/analyze-photo", response_model=PhotoAnalysis)
def analyze(request: PhotoRequest):
    """Colours and tone always; room type, style and existing furniture when the ML extras are installed."""
    try:
        image = decode_data_url(request.image)
    except PhotoError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return analyze_photo(image)
