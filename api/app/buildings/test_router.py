from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.buildings import service
from conftest import (
    FAKE_JPEG,
    MARYLAND_HOST,
    NAIP_HOST,
    FakeNetwork,
    answer,
    answer_with_a_photo,
    unreachable,
)

HOUSE = "7403 Dartmouth Ave, College Park, MD"


def test_aerial_photo_is_served_as_a_jpeg_browsers_may_keep(
    client: TestClient, session: Session, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer_with_a_photo)
    building = service.find_or_create(session, HOUSE)

    response = client.get(building.aerial_url)

    assert building.aerial_url == f"/api/buildings/{building.id}/aerial.jpg"
    assert response.status_code == 200
    assert response.content == FAKE_JPEG
    assert response.headers["content-type"] == "image/jpeg"
    assert "immutable" in response.headers["cache-control"]


def test_imagery_outage_is_a_503_and_the_next_request_tries_again(
    client: TestClient, session: Session, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer(504))
    building = service.find_or_create(session, HOUSE)

    during_outage = client.get(building.aerial_url)
    network.override(NAIP_HOST, answer_with_a_photo)
    afterward = client.get(building.aerial_url)

    assert during_outage.status_code == 503
    assert during_outage.json() == {
        "detail": "The aerial photo service did not answer. Try again in a minute."
    }
    assert "cache-control" not in during_outage.headers
    assert afterward.status_code == 200
    assert afterward.content == FAKE_JPEG


def test_photo_of_a_building_that_may_still_change_is_not_kept(
    client: TestClient, session: Session, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer_with_a_photo)
    network.override(MARYLAND_HOST, unreachable)
    building = service.find_or_create(session, HOUSE)

    response = client.get(building.aerial_url)

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-cache"


def test_unknown_building_has_no_aerial_photo(client: TestClient) -> None:
    response = client.get("/api/buildings/b_nope00/aerial.jpg")

    assert response.status_code == 404
    assert response.json() == {"detail": "Building not found."}
