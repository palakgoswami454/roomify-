"""HTTP routes. Thin layer: validate input, call a service, return JSON."""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.core.config import CATEGORIES, ROOM_TYPES, STYLES
from app.schemas import (AlternativesRequest, PhotoAnalysis, PhotoRequest, Product, RecommendRequest,
                         RecommendResponse, RenderRequest, RenderResponse)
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


@router.get("/render/health")
def render_health(url: str = Query(min_length=10, max_length=300)):
    """Ask a render server whether its models are loaded."""
    try:
        return render_service.server_health(url)
    except render_service.RenderError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.post("/render", response_model=RenderResponse)
def render_room(request: RenderRequest):
    """Redraw the room photo with the plan's furniture (AI concept render)."""
    items = [i.model_dump() for i in request.items]
    prompt = render_service.build_prompt(request.style, request.room_type, items)
    payload = {"image": request.image, "prompt": prompt, "clear_furniture": request.clear_furniture,
               "strength": request.strength, "seed": request.seed}
    try:
        result = render_service.render(request.render_url, payload)
    except render_service.RenderError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc
    return {**result, "prompt": prompt}
