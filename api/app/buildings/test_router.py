import httpx
import pytest
from fastapi.testclient import TestClient

from conftest import FakeNetwork, Handler

HOUSE = "7403 Dartmouth Ave, College Park, MD"
UNRECORDED = "1 Anywhere St, Sometown, MD"
CENSUS_HOST = "geocoding.geo.census.gov"
NOMINATIM_HOST = "nominatim.openstreetmap.org"
NAIP_HOST = "imagery.nationalmap.gov"
JPEG = b"\xff\xd8\xff\xe0 aerial"
NO_CENSUS_MATCH = {"result": {"addressMatches": []}}
TOO_LONG = {"errors": ["Address cannot exceed 100 characters"], "status": "400"}


def answer(status: int, body: object = None) -> Handler:
    return lambda request: httpx.Response(status, json=body, request=request)


def unreachable(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectTimeout("timed out", request=request)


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
        "street_direction",
        "aerial_url",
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


@pytest.mark.parametrize(
    ("census", "nominatim"),
    [
        (unreachable, unreachable),
        (answer(503), answer(429)),
        (answer(200, NO_CENSUS_MATCH), answer(502)),
        (unreachable, answer(200, [])),
    ],
)
def test_lookup_outage_is_a_503_that_says_to_try_again(
    client: TestClient, network: FakeNetwork, census: Handler, nominatim: Handler
) -> None:
    network.override(CENSUS_HOST, census)
    network.override(NOMINATIM_HOST, nominatim)

    response = client.post("/api/buildings", json={"address": UNRECORDED})

    assert response.status_code == 503
    assert response.json() == {
        "detail": "The address lookup services did not answer. Try again in a minute."
    }


def test_address_a_source_refuses_is_a_miss_not_an_outage(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(CENSUS_HOST, answer(400, TOO_LONG))
    network.override(NOMINATIM_HOST, answer(200, []))

    response = client.post("/api/buildings", json={"address": UNRECORDED})

    assert response.status_code == 422
    assert "street number and city" in response.json()["detail"]


def test_blank_address_is_rejected(client: TestClient) -> None:
    assert client.post("/api/buildings", json={"address": "  "}).status_code == 422


def test_unknown_building_is_404(client: TestClient) -> None:
    response = client.get("/api/buildings/b_nope00")

    assert response.status_code == 404
    assert response.json() == {"detail": "Building not found."}


def test_aerial_photo_is_served_as_a_jpeg_browsers_may_keep(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(
        NAIP_HOST,
        lambda request: httpx.Response(
            200, content=JPEG, headers={"content-type": "image/jpeg"}, request=request
        ),
    )
    building = client.post("/api/buildings", json={"address": HOUSE}).json()

    response = client.get(building["aerial_url"])

    assert building["aerial_url"] == f"/api/buildings/{building['id']}/aerial.jpg"
    assert response.status_code == 200
    assert response.content == JPEG
    assert response.headers["content-type"] == "image/jpeg"
    assert "immutable" in response.headers["cache-control"]


def test_building_without_a_photo_has_no_aerial(client: TestClient) -> None:
    building = client.post("/api/buildings", json={"address": HOUSE}).json()

    response = client.get(f"/api/buildings/{building['id']}/aerial.jpg")

    assert building["aerial_url"] is None
    assert response.status_code == 404
    assert response.json() == {"detail": "This building has no aerial photo."}
