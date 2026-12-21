"""Photo analysis tests. The ML models are replaced with stand-ins so tests run offline."""

import base64
import io

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.services.vision import models
from app.services.recommender.colour import colour_to_rgb, room_fit

client = TestClient(app)


def photo_data_url(colour=(220, 200, 170), size=(320, 240)) -> str:
    image = Image.new("RGB", size, colour)
    # A dark band, like a floor, so there are two clear colours.
    for x in range(size[0]):
        for y in range(size[1] * 3 // 4, size[1]):
            image.putpixel((x, y), (90, 60, 40))
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG")
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode()


def test_palette_and_tone_without_ml(monkeypatch):
    monkeypatch.setenv("ROOMIFY_ML", "off")
    data = client.post("/api/analyze-photo", json={"image": photo_data_url()}).json()
    assert data["ml_available"] is False
    assert data["room_type"] is None and data["message"]
    assert 1 <= len(data["palette"]) <= 6
    assert abs(sum(c["share"] for c in data["palette"]) - 1) < 0.01
    assert data["tone"]["summary"].endswith("room")


def test_bad_photo_is_rejected():
    response = client.post("/api/analyze-photo", json={"image": "data:image/jpeg;base64," + "A" * 200})
    assert response.status_code == 400


def test_ml_results_are_passed_through(monkeypatch):
    monkeypatch.setattr(models, "available", lambda: True)
    monkeypatch.setattr(models, "classify_room",
                        lambda img: {"id": "bedroom", "confidence": 0.81, "scores": {"bedroom": 0.81}})
    monkeypatch.setattr(models, "classify_style",
                        lambda img: {"id": "cozy", "confidence": 0.4, "scores": {"cozy": 0.4}})
    monkeypatch.setattr(models, "detect_furniture", lambda img: [
        {"category": "bed", "confidence": 0.52, "box": {"x": 0.1, "y": 0.5, "w": 0.4, "h": 0.4}}])
    data = client.post("/api/analyze-photo", json={"image": photo_data_url()}).json()
    assert data["room_type"]["id"] == "bedroom"
    assert data["detected"][0]["category"] == "bed"


def test_model_failure_still_returns_colours(monkeypatch):
    monkeypatch.setattr(models, "available", lambda: True)

    def broken(img):
        raise OSError("no network")

    monkeypatch.setattr(models, "classify_room", broken)
    data = client.post("/api/analyze-photo", json={"image": photo_data_url()}).json()
    assert data["ml_available"] is False and data["palette"]


def test_colour_words_and_room_fit():
    assert colour_to_rgb("Light beige") != colour_to_rgb("Beige")
    assert colour_to_rgb("Multicolour") is None
    warm_room = ["#C8A27A", "#8A6446"]
    assert room_fit("Medium brown", warm_room) > room_fit("Blue", warm_room)


def test_room_palette_is_validated():
    body = {"room_type": "bedroom", "length_cm": 350, "width_cm": 300, "style": "cozy",
            "budget": 80000, "categories": ["bed"], "room_palette": ["red"]}
    assert client.post("/api/recommend", json=body).status_code == 422
    body["room_palette"] = ["#C8A27A"]
    assert client.post("/api/recommend", json=body).json()["feasible"] is True


def test_model_output_parsing(monkeypatch):
    """Feed the real parsing code outputs shaped like Hugging Face pipelines return."""

    def fake_pipeline(task, model):
        if task == "zero-shot-image-classification":
            def classify(image, candidate_labels):
                scores = [0.7] + [0.3 / (len(candidate_labels) - 1)] * (len(candidate_labels) - 1)
                return [{"label": l, "score": s} for l, s in zip(candidate_labels, scores)]
            return classify

        def detect(image, candidate_labels):
            return [
                {"label": "a bed", "score": 0.4, "box": {"xmin": 10, "ymin": 120, "xmax": 200, "ymax": 230}},
                {"label": "a bed", "score": 0.2, "box": {"xmin": 0, "ymin": 0, "xmax": 5, "ymax": 5}},
                {"label": "a floor lamp", "score": 0.05, "box": {"xmin": 0, "ymin": 0, "xmax": 5, "ymax": 5}},
            ]
        return detect

    monkeypatch.setattr(models, "_pipeline", fake_pipeline)
    image = Image.new("RGB", (320, 240))
    assert models.classify_room(image)["id"] == "bedroom"
    found = models.detect_furniture(image)
    assert [f["category"] for f in found] == ["bed"]  # duplicate merged, weak lamp dropped
    assert found[0]["box"]["w"] == round(190 / 320, 4)
