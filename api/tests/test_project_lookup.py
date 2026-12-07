from fastapi.testclient import TestClient

from app.shared.recorded_http import ReplayTransport
from conftest import (
    CENSUS_HOST,
    CENSUS_ROADS_HOST,
    NOMINATIM_HOST,
    OVERPASS_HOST,
    RECORDED,
    USA_STRUCTURES_HOST,
    FakeNetwork,
    answer,
    unreachable,
)

NO_CENSUS_MATCH = {"result": {"addressMatches": []}}
NO_FEATURES = {"type": "FeatureCollection", "features": []}
HOUSE_WITHOUT_NOMINATIM_POLYGON = "7505 Princeton Ave, College Park, MD"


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


def test_lookup_outage_is_a_503_that_says_to_try_again(
    client: TestClient, network: FakeNetwork
) -> None:
    network.override(CENSUS_HOST, answer(503))
    network.override(NOMINATIM_HOST, answer(503))

    response = client.post(
        "/api/projects", json={"address": "nowhere at all", "title": "Trim repair"}
    )

    assert response.status_code == 503
    assert "did not answer" in response.json()["detail"]
    assert "Try again in a minute" in response.json()["detail"]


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
