from fastapi.testclient import TestClient

from app.main import app
from app.services import images

client = TestClient(app)


def test_only_allowed_hosts_are_fetched():
    assert client.get("/api/image", params={"url": "https://example.com/a.jpg"}).status_code == 400
    assert client.get("/api/image", params={"url": "http://www.ikea.com/a.jpg"}).status_code == 400


def test_cached_image_is_served(monkeypatch):
    url = "https://www.ikea.com/in/en/images/products/test.jpg?f=s"
    images._cache[url] = (b"\x89PNG fake", "image/png")
    response = client.get("/api/image", params={"url": url})
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content == b"\x89PNG fake"
