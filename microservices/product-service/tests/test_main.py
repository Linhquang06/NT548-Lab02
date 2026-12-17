import pytest

from app.main import create_app, validate_product


@pytest.fixture()
def client():
    return create_app().test_client()


def test_health(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.get_json()["status"] == "UP"


def test_list_products(client):
    res = client.get("/api/products")
    assert res.status_code == 200
    assert len(res.get_json()) == 2


def test_get_product(client):
    assert client.get("/api/products/1").get_json()["name"] == "Laptop"
    assert client.get("/api/products/999").status_code == 404


def test_create_product(client):
    res = client.post("/api/products", json={"name": "Keyboard", "price": 49.9, "stock": 5})
    assert res.status_code == 201
    assert res.get_json()["id"] == 3


def test_create_product_invalid(client):
    assert client.post("/api/products", json={"price": 1}).status_code == 400
    assert client.post("/api/products", json={"name": "A", "price": "abc"}).status_code == 400
    assert client.post("/api/products", json={"name": "A", "price": -1}).status_code == 400


def test_delete_product(client):
    assert client.delete("/api/products/2").status_code == 204
    assert client.delete("/api/products/2").status_code == 404


def test_validate_product():
    assert validate_product({"name": "X", "price": 1}) is None
    assert validate_product({"name": "", "price": 1}) == "name is required"
