"""
Photo analysis for the room setup page.

  palette.py   dominant colours and overall tone (Pillow only, always on)
  models.py    optional CLIP room/style classifier and OWL-ViT furniture
               detector (needs requirements-ml.txt; skipped cleanly if missing)
  service.py   combines both into one result for the API
"""

from app.services.vision.service import analyze_photo, decode_data_url  # noqa: F401
