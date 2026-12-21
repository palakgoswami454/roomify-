"""
Fetch product photos on the browser's behalf.

Browsers block reading pixels from other websites' images, which stops the mood
board from being saved as a PNG. Serving the photo from our own API fixes that.
Only https URLs on the hosts below are fetched, and results are cached in memory.
"""

import threading
import urllib.error
import urllib.request
from collections import OrderedDict
from typing import Tuple
from urllib.parse import urlparse

ALLOWED_HOSTS = {"www.ikea.com", "images.unsplash.com"}
MAX_BYTES = 5 * 1024 * 1024
CACHE_ITEMS = 200
TIMEOUT_S = 12

_cache: "OrderedDict[str, Tuple[bytes, str]]" = OrderedDict()
_lock = threading.Lock()


class ImageFetchError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def check_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in ALLOWED_HOSTS:
        raise ImageFetchError("Only product photos from IKEA India and Unsplash can be loaded.", 400)


def fetch_image(url: str) -> Tuple[bytes, str]:
    check_url(url)
    with _lock:
        if url in _cache:
            _cache.move_to_end(url)
            return _cache[url]

    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Roomify image proxy)"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:
            content_type = response.headers.get_content_type()
            if not content_type.startswith("image/"):
                raise ImageFetchError("That address didn't return an image.")
            data = response.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as exc:
        raise ImageFetchError(f"The image host answered {exc.code}.") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise ImageFetchError("The image host couldn't be reached.") from exc
    if len(data) > MAX_BYTES:
        raise ImageFetchError("The image is too large.")

    with _lock:
        _cache[url] = (data, content_type)
        while len(_cache) > CACHE_ITEMS:
            _cache.popitem(last=False)
    return data, content_type
