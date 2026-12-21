"""
Download and load the optional photo models once, so the first photo you
upload in the app doesn't have to wait for them.

    pip install -r requirements-ml.txt
    python scripts/download_models.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.vision import models  # noqa: E402

if not models.available():
    print("torch/transformers aren't installed (or ROOMIFY_ML=off). Run: pip install -r requirements-ml.txt")
    sys.exit(1)

print(f"Loading {models.CLIP_MODEL} and {models.DETECTOR_MODEL} (first run downloads about 1 GB)...")
models.warm_up()
print("Models ready.")
