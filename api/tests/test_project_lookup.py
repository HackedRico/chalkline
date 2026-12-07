import pytest
from fastapi.testclient import TestClient
from httpx import Response

from app.shared.recorded_http import ReplayTransport
from conftest import (
    CENSUS_HOST,
    CENSUS_ROADS_HOST,
    NOMINATIM_HOST,
    OVERPASS_HOST,
    RECORDED,
    USA_STRUCTURES_HOST,
    FakeNetwork,
    Handler,
    answer,
    unreachable,
)

NO_CENSUS_MATCH = {"result": {"addressMatches": []}}
NO_FEATURES = {"type": "FeatureCollection", "features": []}
HOUSE = "7403 Dartmouth Ave, College Park, MD"
HOUSE_WITHOUT_NOMINATIM_POLYGON = "7505 Princeton Ave, College Park, MD"
UNRECORDED = "1 Anywhere St, Sometown, MD"
NEW_HOUSE = "25 New Meadow Ln, College Park, MD 20740"
TOO_LONG = {"errors": ["Address cannot exceed 100 characters"], "status": "400"}


def create_job(client: TestClient, address: str, **fields: object) -> Response:
    return client.post(
        "/api/projects", json={"address": address, "title": "Trim repair", **fields}
    )


def test_the_jobs_building_has_the_contract_shape(client: TestClient) -> None:
    building = create_job(client, HOUSE).json()["building"]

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


def test_jobs_at_one_address_typed_two_ways_share_the_building(
    client: TestClient,
) -> None:
    first = create_job(client, HOUSE).json()
    second = create_job(client, f"  {HOUSE} ").json()

    assert second["building"] == first["building"]


def test_a_blank_address_is_422(client: TestClient) -> None:
    assert create_job(client, "  ").status_code == 422


def test_unmatched_address_is_422(client: TestClient, network: FakeNetwork) -> None:
    network.override(CENSUS_HOST, answer(200, NO_CENSUS_MATCH))
    network.override(NOMINATIM_HOST, answer(200, []))

    response = client.post(
        "/api/projects", json={"address": "nowhere at all", "title": "Trim repair"}
    )

    assert response.status_code == 422
    assert "street number and city" in response.json()["detail"]


def test_unmatched_street_number_is_422_with_the_point_to_pick_near(
    client: TestClient, network: FakeNetwork
) -> None:
    street = {
        "lat": "38.9897",
        "lon": "-76.9378",
        "display_name": "Baltimore Avenue, College Park, Maryland, 20742",
        "category": "highway",
        "type": "primary",
        "osm_type": "way",
        "osm_id": 1,
        "place_rank": 26,
    }
    network.override(CENSUS_HOST, answer(200, NO_CENSUS_MATCH))
    network.override(NOMINATIM_HOST, answer(200, [street]))

    response = client.post(
        "/api/projects", json={"address": "9 Baltimore Ave", "title": "Trim repair"}
    )

    assert response.status_code == 422
    assert response.json()["near"] == {
        "lon": -76.9378,
        "lat": 38.9897,
        "pinpoints": "street",
    }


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

    response = create_job(client, "Baltimore Ave, College Park, MD")

    assert response.status_code == 422
    assert response.json() == {
        "detail": (
            "The address services know Baltimore Avenue, Lakeland, College Park "
            "but not a building at this street number. "
            "Add the street number or check it."
        ),
        "near": None,
    }


def test_project_at_a_picked_point_is_at_the_typed_address(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, answer(200, {"elements": []}))
    for host in (USA_STRUCTURES_HOST, CENSUS_ROADS_HOST):
        network.override(host, answer(200, NO_FEATURES))

    response = client.post(
        "/api/projects",
        json={
            "address": "25 New Meadow Ln, College Park, MD",
            "title": "Trim repair",
            "picked": {"lon": -76.93, "lat": 38.98},
        },
    )

    assert response.status_code == 201
    building = response.json()["building"]
    assert building["address"] == "25 New Meadow Ln, College Park, MD"
    assert (building["lon"], building["lat"]) == (-76.93, 38.98)
    assert CENSUS_HOST not in network.hosts()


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

    response = create_job(client, UNRECORDED)

    assert response.status_code == 503
    assert response.json() == {
        "detail": "The address lookup services did not answer. Try again in a minute."
    }


def test_address_a_source_refuses_is_a_miss_not_an_outage(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(CENSUS_HOST, answer(400, TOO_LONG))
    network.override(NOMINATIM_HOST, answer(200, []))

    response = create_job(client, UNRECORDED)

    assert response.status_code == 422
    assert "street number and city" in response.json()["detail"]


@pytest.mark.parametrize(
    "picked",
    [{"lon": -276.93, "lat": 38.98}, {"lon": -0.1276, "lat": 51.5072}],
    ids=["off the globe", "London"],
)
def test_picked_point_outside_the_united_states_is_refused(
    client: TestClient, network: FakeNetwork, picked: dict[str, float]
) -> None:
    response = create_job(client, NEW_HOUSE, picked=picked)

    assert response.status_code == 422
    assert response.json() == {
        "detail": (
            "Pick a point in the United States, with `lon` from -180 "
            "to -64 and `lat` from 17 to 72."
        )
    }
    assert network.requests == []


def test_a_later_job_at_the_address_leaves_an_agreed_job_on_its_building(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    job = {"address": HOUSE_WITHOUT_NOMINATIM_POLYGON, "title": "Trim repair"}
    first = client.post("/api/projects", json=job).json()
    client.post(
        f"/api/projects/{first['id']}/agreement", json={"revision": first["revision"]}
    )
    network.override(OVERPASS_HOST, ReplayTransport(RECORDED).handle_request)

    later = client.post("/api/projects", json=job).json()
    first_now = client.get(f"/api/projects/{first['id']}").json()

    assert len(first["building"]["footprint"]) == 4
    assert len(later["building"]["footprint"]) > 4
    assert first_now["building"] == first["building"]
    assert first_now["agreed_at"] is not None
