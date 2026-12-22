import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import render

client = TestClient(app)

SOFA = {"id": "IKEAIN-SOFA-01", "category": "sofa", "name": "MANNARP 3-seat sofa", "colour": "Grey-beige",
        "material": "Saxemara fabric, wooden legs", "width_cm": 198, "depth_cm": 95, "height_cm": 97,
        "cx": 225, "cy": 47.5, "rotation": 0}
TABLE = {"id": "t1", "category": "coffee_table", "name": "BORGEBY coffee table", "colour": "Birch",
         "material": "Birch veneer", "width_cm": 70, "depth_cm": 70, "shape": "round",
         "cx": 225, "cy": 170, "rotation": 0}
RUG = {"id": "r1", "category": "rug", "name": "LOHALS rug, flatwoven, 160x230", "colour": "Natural",
       "material": "Jute", "width_cm": 230, "depth_cm": 160, "cx": 225, "cy": 150, "rotation": 0}
OWNED = {"id": "owned-armchair", "category": "armchair", "width_cm": 80, "depth_cm": 80, "cx": 60, "cy": 300,
         "rotation": 90, "owned": True}


def body(facing="top", pieces=None, **extra):
    return {"style": "japandi", "room_type": "living_room", "room_length_cm": 450, "room_width_cm": 380,
            "facing_wall": facing, "pieces": pieces or [SOFA, TABLE, RUG, OWNED], **extra}


def test_descriptions_read_like_furniture():
    assert render.describe(SOFA) == "a grey-beige 3-seat sofa, saxemara fabric, wooden legs"
    assert render.describe(TABLE) == "a birch round coffee table, birch veneer"
    assert render.describe(RUG) == "a natural rug, flatwoven, jute"
    assert render.describe(OWNED) == "an armchair"


@pytest.mark.parametrize("facing,expected", [
    ("top", (10, 20)), ("bottom", (440, 360)), ("left", (360, 10)), ("right", (20, 440)),
])
def test_view_coordinates(facing, expected):
    assert render.to_view(10, 20, facing, 450, 380) == expected


def test_prepare_scene_facing_top():
    data = client.post("/api/render/prepare", json=body()).json()
    assert data["room"] == {"width_cm": 450, "depth_cm": 380}
    ids = [p["id"] for p in data["pieces"]]
    assert ids == ["IKEAIN-SOFA-01", "t1", "r1"]          # owned armchair left out by default
    sofa = data["pieces"][0]
    assert sofa["footprint"] == [[126, 0], [324, 0], [324, 95], [126, 95]]
    assert sofa["height_cm"] == 97 and sofa["flat"] is False
    table, rug = data["pieces"][1], data["pieces"][2]
    assert len(table["footprint"]) == 8 and table["height_cm"] == 45      # default height
    assert rug["flat"] is True and rug["height_cm"] == 1
    assert "japandi" in data["style_prompt"] and "living room" in data["style_prompt"]


def test_prepare_scene_facing_left_swaps_axes():
    data = client.post("/api/render/prepare", json=body("left", [SOFA])).json()
    assert data["room"] == {"width_cm": 380, "depth_cm": 450}
    # The sofa against the top wall is on the right of a photo that faces the left wall.
    us = [u for u, _ in data["pieces"][0]["footprint"]]
    assert min(us) == 285 and max(us) == 380


def test_owned_furniture_drawn_when_asked():
    data = client.post("/api/render/prepare", json=body(include_owned=True)).json()
    assert data["pieces"][-1]["id"] == "owned-armchair"


def test_only_owned_pieces_is_an_error():
    assert client.post("/api/render/prepare", json=body(pieces=[OWNED])).status_code == 422


def test_unknown_category_rejected():
    bad = {**SOFA, "category": "spaceship"}
    assert client.post("/api/render/prepare", json=body(pieces=[bad])).status_code == 422
