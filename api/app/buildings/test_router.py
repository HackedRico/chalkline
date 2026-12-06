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
NEW_HOUSE = "25 New Meadow Ln, College Park, MD 20740"
OVERPASS_HOST = "overpass-api.de"
USA_STRUCTURES_HOST = "services2.arcgis.com"
CENSUS_ROADS_HOST = "tigerweb.geo.census.gov"
NO_FEATURES = {"type": "FeatureCollection", "features": []}
PICKER_BOX = {"west": -76.94, "south": 38.97, "east": -76.93, "north": 38.98}
TOO_LONG = {"errors": ["Address cannot exceed 100 characters"], "status": "400"}


def answer(status: int, body: object = None) -> Handler:
    return lambda request: httpx.Response(status, json=body, request=request)


def unreachable(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectTimeout("timed out", request=request)


def answer_with_a_photo(request: httpx.Request) -> httpx.Response:
    return httpx.Response(
        200, content=JPEG, headers={"content-type": "image/jpeg"}, request=request
    )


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


def test_street_without_a_number_is_a_422_that_says_to_add_the_number(
    client: TestClient, network: FakeNetwork
) -> None:
    street = {
        "lat": "38.9897",
        "lon": "-76.9378",
        "display_name": "Baltimore Avenue, Lakeland, College Park, Maryland, 20742",
        "category": "highway",
        "type": "primary",
        "osm_type": "way",
        "osm_id": 1,
        "place_rank": 26,
    }
    network.override(CENSUS_HOST, answer(200, NO_CENSUS_MATCH))
    network.override(NOMINATIM_HOST, answer(200, [street]))

    response = client.post(
        "/api/buildings", json={"address": "Baltimore Ave, College Park, MD"}
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": (
            "The address services know Baltimore Avenue, Lakeland, College Park "
            "but not a building at this street number. "
            "Add the street number or check it."
        ),
        "near": {"lon": -76.9378, "lat": 38.9897, "pinpoints": "street"},
    }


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
    network.override(NAIP_HOST, answer_with_a_photo)
    building = client.post("/api/buildings", json={"address": HOUSE}).json()

    response = client.get(building["aerial_url"])

    assert building["aerial_url"] == f"/api/buildings/{building['id']}/aerial.jpg"
    assert response.status_code == 200
    assert response.content == JPEG
    assert response.headers["content-type"] == "image/jpeg"
    assert "immutable" in response.headers["cache-control"]


def test_imagery_outage_is_a_503_and_the_next_request_tries_again(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer(504))
    building = client.post("/api/buildings", json={"address": HOUSE}).json()

    during_outage = client.get(building["aerial_url"])
    network.override(NAIP_HOST, answer_with_a_photo)
    afterward = client.get(building["aerial_url"])

    assert during_outage.status_code == 503
    assert during_outage.json() == {
        "detail": "The aerial photo service did not answer. Try again in a minute."
    }
    assert "cache-control" not in during_outage.headers
    assert afterward.status_code == 200
    assert afterward.content == JPEG


def test_photo_of_a_building_that_may_still_change_is_not_kept(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer_with_a_photo)
    network.override("opendata.maryland.gov", unreachable)
    building = client.post("/api/buildings", json={"address": HOUSE}).json()

    response = client.get(building["aerial_url"])

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-cache"


def test_unknown_building_has_no_aerial_photo(client: TestClient) -> None:
    response = client.get("/api/buildings/b_nope00/aerial.jpg")

    assert response.status_code == 404
    assert response.json() == {"detail": "Building not found."}


def test_lookup_from_a_picked_point_keeps_the_typed_address(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, answer(200, {"elements": []}))
    network.override(USA_STRUCTURES_HOST, answer(200, NO_FEATURES))
    network.override(CENSUS_ROADS_HOST, answer(200, NO_FEATURES))
    picked = {"lon": -76.93, "lat": 38.98}

    response = client.post(
        "/api/buildings", json={"address": NEW_HOUSE, "picked": picked}
    )

    assert response.status_code == 200
    building = response.json()
    assert building["address"] == NEW_HOUSE
    assert building["sources"][0]["name"] == "Contractor's pick on the aerial photo"


def test_picked_point_off_the_globe_is_refused(client: TestClient) -> None:
    picked = {"lon": -276.93, "lat": 38.98}

    response = client.post(
        "/api/buildings", json={"address": NEW_HOUSE, "picked": picked}
    )

    assert response.status_code == 422


def test_aerial_around_a_box_is_a_photo(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer_with_a_photo)

    response = client.get("/api/buildings/aerial.jpg", params=PICKER_BOX)

    assert response.status_code == 200
    assert response.headers["content-type"] == "image/jpeg"
    assert response.content == JPEG
    assert network.requests[0].url.params["bbox"] == (
        "-76.9400000,38.9700000,-76.9300000,38.9800000"
    )


@pytest.mark.parametrize(
    "box",
    [
        PICKER_BOX | {"west": -76.92},
        PICKER_BOX | {"north": 38.97},
        PICKER_BOX | {"west": -77.0},
    ],
)
def test_aerial_around_a_box_turned_inside_out_or_too_wide_is_refused(
    client: TestClient, network: FakeNetwork, box: dict[str, float]
) -> None:
    response = client.get("/api/buildings/aerial.jpg", params=box)

    assert response.status_code == 422
    assert network.requests == []


def test_aerial_around_a_box_while_imagery_is_down_is_a_503(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, unreachable)

    response = client.get("/api/buildings/aerial.jpg", params=PICKER_BOX)

    assert response.status_code == 503
