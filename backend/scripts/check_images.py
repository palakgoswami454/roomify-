"""
Check that every product image URL in data/furniture.json still loads.

Run from the backend folder (needs internet):
    python scripts/check_images.py

Broken photos never break the app (the frontend shows a drawn placeholder),
but this tells you which URLs to replace in scripts/generate_dataset.py.
"""

import json
import sys
import urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data" / "furniture.json"


def main() -> int:
    products = json.loads(DATA.read_text(encoding="utf-8"))
    urls = sorted({p["image_url"] for p in products})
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
