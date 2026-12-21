"""
AI room render: build a text prompt from the plan and forward the request to a
render server (ai_render/render_server.py, usually running on Google Colab).

The render server's address is chosen by the user, so only these are accepted:
  * https on a tunnel host (trycloudflare.com, ngrok, gradio.live) or a host in
    the ROOMIFY_RENDER_HOSTS environment variable (comma-separated)
  * http://localhost or 127.0.0.1 (for `render_server.py --fake` on your machine)
"""

import json
import os
import urllib.error
import urllib.request
from typing import Dict, List
from urllib.parse import urlparse

from app.core.config import CATEGORIES, ROOM_TYPES, STYLES

TUNNEL_SUFFIXES = (".trycloudflare.com", ".ngrok-free.app", ".ngrok.io", ".ngrok.app", ".gradio.live")
RENDER_TIMEOUT_S = 600

STYLE_WORDS = {
    "minimalist": "minimalist, clean lines, uncluttered, pale oak and white",
    "japandi": "japandi, light ash wood, linen, calm neutral tones, low furniture",
    "bohemian": "bohemian, rattan, plants, layered patterned textiles, warm earthy colours",
    "modern": "modern, sleek, walnut and matte black metal, crisp lines",
    "luxury": "luxurious, velvet, marble, brushed brass, rich deep tones",
    "cozy": "cozy, warm wood, soft boucle, throws and cushions, warm lamp light",
}


class RenderError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def check_render_url(url: str) -> str:
    parsed = urlparse(url.strip())
    host = (parsed.hostname or "").lower()
    extra = {h.strip().lower() for h in os.environ.get("ROOMIFY_RENDER_HOSTS", "").split(",") if h.strip()}
    if parsed.scheme == "http" and host in ("localhost", "127.0.0.1"):
        return url.strip().rstrip("/")
    if parsed.scheme == "https" and (host.endswith(TUNNEL_SUFFIXES) or host in extra):
        return url.strip().rstrip("/")
    raise RenderError(
        "Use the https://...trycloudflare.com address the Colab notebook prints "
        "(or http://localhost:8100 for the preview server).", 400)


def describe_item(item: Dict) -> str:
    noun = CATEGORIES.get(item["category"], {}).get("label", item["category"]).lower()
    colour = item.get("colour", "").split("/")[0].strip().lower()
    material = item.get("material", "").split(",")[0].strip().lower()
    count = item.get("quantity", 1)
    prefix = "two " if count == 2 else f"{count} " if count > 2 else "a "
    plural = "s" if count > 1 and not noun.endswith("s") else ""
    details = ", ".join(p for p in (colour, material) if p)
    return f"{prefix}{noun}{plural}" + (f" ({details})" if details else "")


def build_prompt(style: str, room_type: str, items: List[Dict]) -> str:
    room = ROOM_TYPES[room_type]["label"].lower()
    pieces = "; ".join(describe_item(i) for i in items if i["category"] != "rug")
    rugs = [i for i in items if i["category"] == "rug"]
    rug = f", {describe_item(rugs[0])} on the floor" if rugs else ""
    return (
        f"interior design photo of a {STYLE_WORDS.get(style, STYLES[style]['label'])} {room}, "
        f"furnished with {pieces}{rug}. Realistic, natural daylight, eye-level camera, "
        "high detail, magazine interior photography"
    )


def _request_json(url: str, payload: Dict = None, timeout: int = 15) -> Dict:
    data = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(url, data=data, method="POST" if data else "GET",
                                     headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as exc:
        try:
            detail = json.loads(exc.read().decode()).get("detail")
        except Exception:  # noqa: BLE001
            detail = None
        raise RenderError(detail or f"The render server answered {exc.code}.", 502 if exc.code >= 500 else 400) from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise RenderError("The render server can't be reached. Check the Colab notebook is still running "
                          "and the address is current (it changes on every restart).") from exc


def server_health(url: str) -> Dict:
    return _request_json(f"{check_render_url(url)}/health", timeout=10)


def render(url: str, payload: Dict) -> Dict:
    return _request_json(f"{check_render_url(url)}/render", payload, timeout=RENDER_TIMEOUT_S)
