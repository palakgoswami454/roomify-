"""Run with:  pytest  (from the backend folder)"""

from fastapi.testclient import TestClient

from app.main import app
from app.services.recommender.optimizer import choose_one_per_group

client = TestClient(app)

LIVING_ROOM = {
    "room_type": "living_room",
    "length_cm": 450,
    "width_cm": 380,
    "style": "japandi",
    "budget": 150000,
    "categories": ["sofa", "coffee_table", "tv_unit", "rug", "floor_lamp"],
}


def test_dataset_has_at_least_100_products():
    health = client.get("/api/health").json()
    assert health["sample_products"] >= 100
    assert health["real_products"] >= 100


def test_default_plan_uses_real_products_with_store_links():
    data = client.post("/api/recommend", json=LIVING_ROOM).json()
    assert data["feasible"] is True
    for item in data["items"]:
        assert item["is_sample"] is False
        assert item["product_url"].startswith("https://")
        assert item["price_checked"]


def test_sample_mode_uses_only_samples():
    data = client.post("/api/recommend", json={**LIVING_ROOM, "catalog": "sample"}).json()
    assert data["items"] and all(item["is_sample"] for item in data["items"])


def test_plan_stays_within_budget_and_covers_each_category():
    data = client.post("/api/recommend", json=LIVING_ROOM).json()
    assert data["feasible"] is True
    assert data["total_cost"] <= LIVING_ROOM["budget"]
    assert {i["category"] for i in data["items"]} == set(LIVING_ROOM["categories"])
    assert data["remaining_budget"] == LIVING_ROOM["budget"] - data["total_cost"]


def test_small_budget_returns_suggestions():
    data = client.post("/api/recommend", json={**LIVING_ROOM, "budget": 5000}).json()
    assert data["feasible"] is False
    kinds = {s["kind"] for s in data["suggestions"]}
    assert "increase_budget" in kinds


def test_items_fit_inside_the_room():
    payload = {**LIVING_ROOM, "room_type": "bedroom", "length_cm": 300, "width_cm": 280,
               "categories": ["bed", "wardrobe", "nightstand"]}
    data = client.post("/api/recommend", json=payload).json()
    for item in data["items"]:
        assert max(item["width_cm"], item["depth_cm"]) <= 300
        assert min(item["width_cm"], item["depth_cm"]) <= 280


def test_invalid_input_gives_readable_error():
    response = client.post("/api/recommend", json={**LIVING_ROOM, "budget": -10})
    assert response.status_code == 422
    assert "Budget" in response.json()["detail"]


def test_category_must_suit_room_type():
    response = client.post("/api/recommend", json={**LIVING_ROOM, "categories": ["bed"]})
    assert response.status_code == 422


def test_optimizer_picks_best_affordable_mix():
    groups = {
        "a": [("a1", 600, 1.0), ("a2", 200, 0.5)],
        "b": [("b1", 600, 1.0), ("b2", 300, 0.6)],
    }
    chosen = choose_one_per_group(groups, budget=900)
    assert {k: v[0] for k, v in chosen.items()} in ({"a": "a1", "b": "b2"}, {"a": "a2", "b": "b1"})
    assert choose_one_per_group(groups, budget=400) is None


def test_alternatives_exclude_current_item():
    first = client.post("/api/recommend", json=LIVING_ROOM).json()["items"][0]
    alts = client.post("/api/alternatives", json={
        **{k: LIVING_ROOM[k] for k in ("room_type", "length_cm", "width_cm", "style")},
        "category": first["category"], "exclude_ids": [first["id"]],
    }).json()
    assert alts and all(a["id"] != first["id"] and a["category"] == first["category"] for a in alts)


BEDROOM = {
    "room_type": "bedroom", "length_cm": 350, "width_cm": 300, "style": "cozy", "budget": 90000,
    "categories": ["bed", "wardrobe", "nightstand", "rug", "floor_lamp"],
}


def test_every_plan_stays_within_budget_and_is_distinct():
    data = client.post("/api/recommend", json={**LIVING_ROOM, "budget": 60000}).json()
    assert data["plans"]
    keys = set()
    for plan in data["plans"]:
        assert plan["total_cost"] <= 60000
        assert plan["total_cost"] == sum(i["price"] * i["quantity"] for i in plan["items"])
        keys.add(tuple(sorted(i["id"] for i in plan["items"])))
    assert len(keys) == len(data["plans"])
    assert data["selected_plan"] in {p["id"] for p in data["plans"]}
    costs = [p["total_cost"] for p in data["plans"]]
    assert costs == sorted(costs)


def test_quantities_multiply_the_cost():
    data = client.post("/api/recommend", json={**BEDROOM, "quantities": {"nightstand": 2}}).json()
    nightstand = next(i for i in data["items"] if i["category"] == "nightstand")
    assert nightstand["quantity"] == 2
    spend = next(r for r in data["category_breakdown"] if r["category"] == "nightstand")
    assert spend["amount"] == nightstand["price"] * 2


def test_quantity_limits_and_owned_overlap_are_rejected():
    assert client.post("/api/recommend", json={**BEDROOM, "quantities": {"bed": 2}}).status_code == 422
    assert client.post("/api/recommend", json={**BEDROOM, "quantities": {"nightstand": 5}}).status_code == 422
    owned_bed = [{"category": "bed", "width_cm": 165, "depth_cm": 210}]
    assert client.post("/api/recommend", json={**BEDROOM, "owned": owned_bed}).status_code == 422


def test_owned_items_are_not_bought():
    owned_bed = [{"category": "bed", "width_cm": 165, "depth_cm": 210}]
    payload = {**BEDROOM, "categories": ["wardrobe", "nightstand"], "owned": owned_bed}
    data = client.post("/api/recommend", json=payload).json()
    assert data["feasible"] is True
    assert {i["category"] for i in data["items"]} == {"wardrobe", "nightstand"}
