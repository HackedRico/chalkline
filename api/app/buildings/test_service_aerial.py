import pytest
from sqlalchemy.orm import Session

from app.buildings import service
from app.buildings.geometry import METERS_PER_DEGREE
from app.buildings.testing import (
    HOUSE,
    HOUSE_WITHOUT_NOMINATIM_POLYGON,
    NAIP_CREDIT,
    recorded,
    used_for,
)
from conftest import (
    FAKE_JPEG,
    MARYLAND_HOST,
    NAIP_HOST,
    OVERPASS_HOST,
    FakeNetwork,
    answer,
    answer_with_a_photo,
    unreachable,
)


def test_lookup_does_not_wait_for_the_aerial_photo(
    session: Session, network: FakeNetwork
) -> None:
    building = service.find_or_create(session, HOUSE)

    assert NAIP_HOST not in network.hosts()
    assert building.aerial_url == f"/api/buildings/{building.id}/aerial.jpg"


def test_aerial_photo_covers_a_square_around_the_building_and_is_credited(
    session: Session, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer_with_a_photo)
    building = service.find_or_create(session, HOUSE)

    jpeg = service.aerial_jpeg(session, building.id)

    assert jpeg == FAKE_JPEG
    assert used_for(building, NAIP_CREDIT) == ["aerial photo of the site"]
    bbox = network.requests[-1].url.params["bbox"]
    west, south, east, north = (float(degrees) for degrees in bbox.split(","))
    assert (west + east) / 2 == pytest.approx(building.lon, abs=1e-6)
    assert (south + north) / 2 == pytest.approx(building.lat, abs=1e-6)
    assert (north - south) * METERS_PER_DEGREE == pytest.approx(
        service.AERIAL_SIDE_M, abs=0.1
    )


def test_aerial_photo_is_fetched_once(session: Session, network: FakeNetwork) -> None:
    network.override(NAIP_HOST, answer_with_a_photo)
    building = service.find_or_create(session, HOUSE)
    service.aerial_jpeg(session, building.id)
    network.override(NAIP_HOST, unreachable)

    assert service.aerial_jpeg(session, building.id) == FAKE_JPEG
    assert network.hosts().count(NAIP_HOST) == 1


def test_photo_missed_in_an_imagery_outage_arrives_on_the_next_request(
    session: Session, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer(504))
    building = service.find_or_create(session, HOUSE)
    with pytest.raises(service.SourcesUnavailable, match="Try again in a minute"):
        service.aerial_jpeg(session, building.id)
    credit_during_outage = used_for(building, NAIP_CREDIT)
    network.override(NAIP_HOST, answer_with_a_photo)

    assert service.aerial_jpeg(session, building.id) == FAKE_JPEG
    assert credit_during_outage == []
    assert used_for(building, NAIP_CREDIT) == ["aerial photo of the site"]


def test_photo_of_a_building_improved_at_the_same_spot_is_kept(
    session: Session, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer_with_a_photo)
    network.override(MARYLAND_HOST, unreachable)
    during_outage = service.find_or_create(session, HOUSE)
    service.aerial_jpeg(session, during_outage.id)
    network.override(MARYLAND_HOST, recorded)
    network.override(NAIP_HOST, unreachable)

    afterward = service.find_or_create(session, HOUSE)

    assert afterward.year_built == 1918
    assert used_for(afterward, NAIP_CREDIT) == ["aerial photo of the site"]
    assert service.aerial_jpeg(session, afterward.id) == FAKE_JPEG


def test_photo_of_a_building_that_moved_is_fetched_again(
    session: Session, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, answer_with_a_photo)
    network.override(OVERPASS_HOST, unreachable)
    during_outage = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)
    spot_during_outage = (during_outage.lon, during_outage.lat)
    service.aerial_jpeg(session, during_outage.id)
    network.override(OVERPASS_HOST, recorded)

    afterward = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)
    credit_before_the_new_photo = used_for(afterward, NAIP_CREDIT)
    service.aerial_jpeg(session, afterward.id)

    assert (afterward.lon, afterward.lat) != spot_during_outage
    assert credit_before_the_new_photo == []
    assert network.hosts().count(NAIP_HOST) == 2


def test_unknown_building_has_no_aerial_photo(session: Session) -> None:
    assert service.aerial_jpeg(session, "b_nope00") is None
