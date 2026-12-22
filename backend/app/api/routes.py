"""HTTP routes. Thin layer: validate input, call a service, return JSON."""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.core.config import CATEGORIES, ROOM_TYPES, STYLES
from app.schemas import (AlternativesRequest, PhotoAnalysis, PhotoRequest, Product, RecommendRequest,
                         RecommendResponse, RenderPrepareRequest, RenderPrepareResponse)
from app.services.catalog import FurnitureCatalog, get_catalog
from app.services.recommender import BaseRecommender, get_recommender
from app.services import render as render_service
from app.services.images import ImageFetchError, fetch_image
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


@router.get("/image")
def proxy_image(url: str = Query(min_length=10, max_length=600)):
    """A product photo served from this API, so the mood board can be saved as a PNG."""
    try:
        data, content_type = fetch_image(url)
    except ImageFetchError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc
    return Response(content=data, media_type=content_type, headers={"Cache-Control": "public, max-age=86400"})


@router.post("/render/prepare", response_model=RenderPrepareResponse)
def render_prepare(request: RenderPrepareRequest):
    """Floor plan -> scene for the AI render server: positions as seen in the photo, heights, descriptions."""
    if not any(not p.owned or request.include_owned for p in request.pieces):
        raise HTTPException(status_code=422, detail="Add at least one new piece to draw.")
    return render_service.prepare_scene(request.model_dump())
