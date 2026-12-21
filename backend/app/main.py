"""
Roomify API entry point.

Run from the backend folder:
    uvicorn app.main:app --reload --port 8000
Interactive docs: http://localhost:8000/docs
"""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router
from app.core.config import APP_NAME, APP_VERSION, CORS_ORIGIN_REGEX, CORS_ORIGINS
from app.services.catalog import CatalogError

app = FastAPI(title=APP_NAME, version=APP_VERSION,
              description="Furniture recommendations within a budget for the Roomify MVP.")

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_methods=["*"],
    allow_headers=["*"],
)

FIELD_LABELS = {
    "room_type": "Room type",
    "length_cm": "Room length",
    "width_cm": "Room width",
    "budget": "Budget",
    "style": "Style",
    "categories": "Furniture items",
    "category": "Furniture category",
}


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError):
    """Turn Pydantic's error list into short, readable messages for the UI."""
    messages = []
    for error in exc.errors():
        field = next((str(part) for part in reversed(error.get("loc", [])) if isinstance(part, str)), "")
        text = str(error.get("msg", "Invalid value")).removeprefix("Value error, ")
        label = FIELD_LABELS.get(field)
        messages.append(f"{label}: {text}" if label and field != "body" else text)
    return JSONResponse(status_code=422, content={"detail": " ".join(messages), "errors": messages})


@app.exception_handler(CatalogError)
async def catalog_error_handler(_: Request, exc: CatalogError):
    return JSONResponse(status_code=500, content={"detail": str(exc)})


app.include_router(router)


@app.get("/")
def root():
    return {"name": APP_NAME, "version": APP_VERSION, "docs": "/docs"}
