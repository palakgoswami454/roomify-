"""Vercel entry point: serves the existing FastAPI backend as one Vercel Function.

vercel.json rewrites every /api/* request here; FastAPI then matches the
original path (all Roomify routes already live under /api).
"""
import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

# The heavy photo models (torch) don't fit a serverless function; the
# lightweight colour analysis still runs.
os.environ.setdefault("ROOMIFY_ML", "off")

from app.main import app  # noqa: E402  (FastAPI instance Vercel looks for)
