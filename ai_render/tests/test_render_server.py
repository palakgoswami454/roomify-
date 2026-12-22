"""Render server in preview mode (no models): the API flow and the 'room stays the same' guarantee."""
import base64
import io
import sys
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import render_server as rs  # noqa: E402
from test_room_geometry import H, U, V, W, synthetic_camera  # noqa: E402

rs.STATE.update(status="ready", mode="fake", detail=None)
import threading  # noqa: E402

threading.Thread(target=rs.worker, daemon=True).start()
client = TestClient(rs.app)


def photo_url():
    # A photo-like image: smooth gradients with a little texture.
    yy, xx = np.mgrid[0:H, 0:W]
    rng = np.random.default_rng(0)
    arr = np.stack([120 + 80 * xx / W, 140 + 60 * yy / H, 110 + 40 * np.sin(xx / 37) * np.cos(yy / 23)], axis=2)
    arr = np.clip(arr + rng.normal(0, 3, arr.shape), 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode(), arr


def scene(image):
    project = synthetic_camera(5, 12)
    quad = [project(0, 0), project(U, 0), project(U, 300), project(0, 300)]
    return {
        "image": image,
        "room": {"width_cm": U, "depth_cm": V},
        "quad": [[x / W, y / H] for x, y in quad],
        "pieces": [
            {"id": "sofa", "label": "Sofa", "prompt": "a grey sofa", "footprint": [[100, 0], [320, 0], [320, 95], [100, 95]], "height_cm": 85},
            {"id": "rug", "label": "Rug", "prompt": "a jute rug", "footprint": [[90, 80], [330, 80], [330, 250], [90, 250]], "flat": True},
            {"id": "far", "label": "Lamp", "prompt": "a lamp", "footprint": [[100, 600], [130, 600], [130, 630], [100, 630]], "height_cm": 150},
        ],
    }


def test_preview_and_job_keep_the_room():
    url, original = photo_url()
    body = scene(url)
    prev = client.post("/preview", json=body).json()
    assert prev["placed"] == ["rug", "sofa"] and prev["skipped"][0]["id"] == "far"
    assert prev["camera"]["height_cm"] == pytest.approx(140, rel=0.03)

    job = client.post("/jobs", json=body).json()
    for _ in range(100):
        state = client.get(f"/jobs/{job['id']}").json()
        if state["status"] in ("done", "error"):
            break
        time.sleep(0.1)
    assert state["status"] == "done", state
    result = state["result"]
    out = np.array(Image.open(io.BytesIO(base64.b64decode(result["image"].split(",")[1]))))
    # Pixels far from every outline must be unchanged (JPEG noise aside).
    from room_geometry import FloorCamera, layout_outlines, polygon_mask, to_pixels
    cam = FloorCamera.from_quad(to_pixels(body["quad"], W, H), W, H, U)
    outlines, _ = layout_outlines(cam, body["pieces"])
    touched = np.zeros((H, W), bool)
    for o in outlines:
        touched |= np.array(polygon_mask((W, H), o.polygon, grow=12)) > 0
    diff = np.abs(out.astype(int) - original.astype(int)).mean(axis=2)
    assert diff[~touched].mean() < 2.5        # only JPEG noise outside the pieces
    assert np.percentile(diff[~touched], 99) < 8
    assert diff[touched].mean() > 20          # the pieces were painted


def test_bad_floor_shape_is_rejected_with_a_reason():
    url, _ = photo_url()
    body = scene(url)
    body["quad"] = [[0.3, 0.5], [0.7, 0.5], [0.7, 1.0], [0.3, 1.0]]
    res = client.post("/preview", json=body)
    assert res.status_code == 400 and "parallel" in res.json()["detail"]


def test_analyze_without_models_returns_a_starting_shape():
    url, _ = photo_url()
    data = client.post("/analyze", json={"image": url}).json()
    assert data["detected"] is False and len(data["quad"]) == 4


def test_unknown_job():
    assert client.get("/jobs/nope").status_code == 404


def test_real_mode_flow_protects_windows_and_clears(monkeypatch):
    """The real-model path with stand-in models: windows are never painted, furniture is cleared first."""
    url, original = photo_url()
    body = scene(url)
    # A "window" right where the sofa's outline reaches up the back wall, and an old chair on the floor.
    labels = np.zeros((H, W), np.int64)                       # 0 = wall
    project = synthetic_camera(5, 12)
    sx, sy = project(210, 0, 70)
    labels[int(sy) - 40:int(sy) + 10, int(sx) - 60:int(sx) + 60] = 8      # windowpane
    labels[690:740, 900:980] = 19                                          # chair, bottom right
    names = {0: "wall", 3: "floor", 8: "windowpane", 19: "chair"}

    class FakeGenerator:
        def __init__(self, *_):
            pass

        def manual_seed(self, _):
            return self

    class FakeTorch:
        Generator = FakeGenerator

    calls = []

    def fake_inpaint(**kw):
        calls.append(kw["prompt"])
        class Out:  # noqa: D401
            images = [Image.new("RGB", (kw["width"], kw["height"]), (255, 0, 0))]
        return Out()

    monkeypatch.setitem(rs.MODELS, "torch", FakeTorch)
    monkeypatch.setitem(rs.MODELS, "seg", object())
    monkeypatch.setitem(rs.MODELS, "seg_names", names)
    monkeypatch.setitem(rs.MODELS, "inpaint", fake_inpaint)
    monkeypatch.setitem(rs.MODELS, "lama", object())
    monkeypatch.setattr(rs, "segment", lambda image: labels)
    monkeypatch.setattr(rs, "lama_inpaint", lambda image, mask: Image.new("RGB", image.size, (0, 0, 255)))
    monkeypatch.setitem(rs.STATE, "mode", "sdxl")

    body["clear_furniture"] = True
    job = {}
    result = rs.render_scene(rs.Scene(**body), job)
    out = np.array(Image.open(io.BytesIO(base64.b64decode(result["image"].split(",")[1]))))
    window = labels == 8
    chair = labels == 19
    diff = np.abs(out.astype(int) - original.astype(int)).mean(axis=2)
    assert diff[window].mean() < 3                         # window untouched though the sofa overlaps it
    assert out[chair][:, 2].mean() > 200                   # old chair replaced by the (blue) cleared fill
    assert result["cleared"] is True and len(calls) == 2  # rug + sofa painted, far lamp skipped
    assert "grey sofa" in calls[1] and "standing on the floor" in calls[1]
    assert "lying flat" in calls[0]
