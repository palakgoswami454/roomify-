import base64
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.services import render

client = TestClient(app)


def photo() -> str:
    buffer = io.BytesIO()
    Image.new("RGB", (64, 48), (200, 180, 150)).save(buffer, format="JPEG")
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode()


ITEMS = [
    {"category": "bed", "name": "MALM", "colour": "White", "material": "Particleboard", "quantity": 1},
    {"category": "nightstand", "colour": "Dark grey", "material": "Engineered wood", "quantity": 2},
    {"category": "rug", "colour": "Natural", "material": "Jute, flatwoven"},
]


@pytest.mark.parametrize("url", ["https://abc-def.trycloudflare.com", "http://localhost:8100", "http://127.0.0.1:8100/"])
def test_accepted_render_urls(url):
    assert render.check_render_url(url).startswith(url.split(":")[0])


@pytest.mark.parametrize("url", ["https://example.com", "http://abc.trycloudflare.com", "ftp://localhost", "http://10.0.0.5"])
def test_rejected_render_urls(url):
    with pytest.raises(render.RenderError):
        render.check_render_url(url)


def test_prompt_describes_the_plan():
    prompt = render.build_prompt("japandi", "bedroom", ITEMS)
    assert "japandi" in prompt and "bedroom" in prompt
    assert "two nightstands (dark grey, engineered wood)" in prompt
    assert "rug (natural, jute) on the floor" in prompt


def test_render_route_forwards_and_returns_prompt(monkeypatch):
    sent = {}

    def fake_render(url, payload):
        sent.update(url=url, payload=payload)
        return {"image": "data:image/jpeg;base64,AAAA", "seconds": 1.2, "seed": 7, "cleared": False}

    monkeypatch.setattr(render, "render", fake_render)
    body = {"render_url": "https://x.trycloudflare.com", "image": photo(), "style": "japandi",
            "room_type": "bedroom", "items": ITEMS, "strength": 0.7}
    data = client.post("/api/render", json=body).json()
    assert data["seed"] == 7 and "japandi" in data["prompt"]
    assert sent["payload"]["strength"] == 0.7 and sent["payload"]["prompt"] == data["prompt"]


def test_render_route_rejects_bad_url():
    body = {"render_url": "https://example.com/x", "image": photo(), "style": "japandi",
            "room_type": "bedroom", "items": ITEMS}
    assert client.post("/api/render", json=body).status_code == 400
