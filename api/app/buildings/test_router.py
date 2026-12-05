import httpx
from fastapi.testclient import TestClient

from conftest import FakeNetwork

HOUSE = "7403 Dartmouth Ave, College Park, MD"


def test_lookup_returns_the_contract_shape(client: TestClient) -> None:
    response = client.post("/api/buildings", json={"address": HOUSE})

    assert response.status_code == 200
    building = response.json()
    assert set(building) == {
        "id",
        "address",
        "lat",
        "lon",
        "footprint",
        "levels",
        "height_m",
        "roof_shape",
        "year_built",
        "living_area_sqft",
        "sources",
    }
    assert building["id"].startswith("b_")
    assert all(len(point) == 2 for point in building["footprint"])
    assert set(building["sources"][0]) == {"name", "url", "license", "used_for"}


def test_same_address_twice_returns_the_same_building(client: TestClient) -> None:
    first = client.post("/api/buildings", json={"address": HOUSE}).json()
    second = client.post("/api/buildings", json={"address": f"  {HOUSE} "}).json()

    assert second == first
    assert client.get(f"/api/buildings/{first['id']}").json() == first


def test_unmatched_address_says_what_to_check(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(
        "nominatim.openstreetmap.org",
        lambda request: httpx.Response(200, json=[], request=request),
    )

    response = client.post(
        "/api/buildings", json={"address": "4130 Campus Dr, College Park, MD"}
    )

    assert response.status_code == 422
    assert "street number and city" in response.json()["detail"]


def test_blank_address_is_rejected(client: TestClient) -> None:
    assert client.post("/api/buildings", json={"address": "  "}).status_code == 422


def test_unknown_building_is_404(client: TestClient) -> None:
    response = client.get("/api/buildings/b_nope00")

    assert response.status_code == 404
    assert response.json() == {"detail": "Building not found."}
