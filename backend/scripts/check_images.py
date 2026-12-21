"""
Check that every product image URL in the sample and real catalogues still loads.

Run from the backend folder (needs internet):
    python scripts/check_images.py

Broken photos never break the app (the frontend shows a drawn placeholder),
but this tells you which URLs to replace (data/real/*.csv for real products,
scripts/generate_dataset.py for samples).
"""

import json
import sys
import urllib.request
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
FILES = [DATA_DIR / "furniture.json", DATA_DIR / "furniture_real.json"]


def main() -> int:
    products = [p for path in FILES if path.exists() for p in json.loads(path.read_text(encoding="utf-8"))]
    urls = sorted({p["image_url"] for p in products if p.get("image_url")})
    broken = []
    for url in urls:
        try:
            request = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "roomify-check"})
            with urllib.request.urlopen(request, timeout=10) as response:
                ok = response.status == 200 and response.headers.get_content_type().startswith("image/")
        except Exception:  # noqa: BLE001 - any failure means the image is unusable
            ok = False
        print(("OK     " if ok else "BROKEN ") + url)
        if not ok:
            broken.append(url)
    print(f"\n{len(urls) - len(broken)} of {len(urls)} unique images load.")
    return 1 if broken else 0


if __name__ == "__main__":
    sys.exit(main())
