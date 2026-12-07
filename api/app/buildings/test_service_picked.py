from urllib.parse import unquote_plus

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.buildings import service
from app.buildings.geometry import to_lon_lat
from app.buildings.models import Building
from app.buildings.testing import (
    CONTRACTOR_PICK,
    HOUSE,
    NEW_HOUSE,
    NO_FEATURES,
    PICKED_BY_NEARNESS,
    PICKED_LOCATION,
    USA_STRUCTURES_CREDIT,
    overpass_answers,
    square_way,
    structures_body,
    used_for,
)
from conftest import (
    CENSUS_HOST,
    CENSUS_ROADS_HOST,
    NOMINATIM_HOST,
    ORIGIN,
    USA_STRUCTURES_HOST,
    FakeNetwork,
    answer,
    structure,
)


def test_picked_spot_builds_the_building_under_the_click(
    session: Session, network: FakeNetwork
) -> None:
    neighbor = square_way(2, east_m=20, north_m=-5)
    clicked = square_way(1, east_m=-5, north_m=-5)
    network.override(USA_STRUCTURES_HOST, answer(200, NO_FEATURES))
    network.override(CENSUS_ROADS_HOST, answer(200, NO_FEATURES))
    overpass_answers(network, neighbor, clicked)

    building = service.find_or_create(session, NEW_HOUSE, ORIGIN)

    assert building.address == NEW_HOUSE
    assert (building.lon, building.lat) == pytest.approx(ORIGIN, abs=1e-6)
    assert used_for(building, CONTRACTOR_PICK) == [PICKED_LOCATION]
    assert used_for(building, "OpenStreetMap") == ["footprint"]
    assert PICKED_BY_NEARNESS not in used_for(building, "Chalkline estimate")
    assert CENSUS_HOST not in network.hosts()
    assert NOMINATIM_HOST not in network.hosts()
    assert "around:15," in unquote_plus(network.requests[0].content.decode())


def test_picked_spot_osm_has_not_drawn_gets_the_structure_under_it(
    session: Session, network: FakeNetwork
) -> None:
    under_the_click = structure(None, -6, -4, side_m=12)
    overpass_answers(network)
    network.override(USA_STRUCTURES_HOST, answer(200, structures_body(under_the_click)))

    building = service.find_or_create(session, NEW_HOUSE, ORIGIN)

    assert used_for(building, USA_STRUCTURES_CREDIT)[0].startswith("footprint")
    structures_asked = next(
        request
        for request in network.requests
        if request.url.host == USA_STRUCTURES_HOST
    )
    assert structures_asked.url.params["distance"] == "15"


def test_picked_spot_with_no_building_on_record_is_a_rectangle_at_the_click(
    session: Session, network: FakeNetwork
) -> None:
    overpass_answers(network)
    network.override(USA_STRUCTURES_HOST, answer(200, NO_FEATURES))
    network.override(CENSUS_ROADS_HOST, answer(200, NO_FEATURES))

    building = service.find_or_create(session, NEW_HOUSE, ORIGIN)

    assert (building.lon, building.lat) == ORIGIN
    assert used_for(building, "Chalkline estimate")[0] == (
        "footprint as a 12 m by 9 m rectangle because "
        "OpenStreetMap has no building within 15 m "
        "and USA Structures has no building for this address within 15 m"
    )


def test_picking_the_same_address_twice_keeps_both_buildings(
    session: Session, network: FakeNetwork
) -> None:
    network.override(USA_STRUCTURES_HOST, answer(200, NO_FEATURES))
    overpass_answers(network, square_way(1, east_m=-5, north_m=-5))
    first = service.find_or_create(session, NEW_HOUSE, ORIGIN)
    next_door = to_lon_lat((40, 0), ORIGIN)
    overpass_answers(network, square_way(2, east_m=35, north_m=-5))

    second = service.find_or_create(session, NEW_HOUSE, next_door)

    assert second.id != first.id
    session.refresh(first)
    assert (first.lon, first.lat) == pytest.approx(ORIGIN, abs=1e-6)
    assert (second.lon, second.lat) == pytest.approx(next_door, abs=1e-6)


def test_a_pick_under_a_stored_address_leaves_that_building_alone(
    session: Session, network: FakeNetwork
) -> None:
    stored = service.find_or_create(session, HOUSE)
    footprint_before = list(stored.footprint)
    overpass_answers(network)
    network.override(USA_STRUCTURES_HOST, answer(200, NO_FEATURES))

    picked = service.find_or_create(session, stored.address, ORIGIN)

    assert picked.id != stored.id
    session.refresh(stored)
    assert stored.footprint == footprint_before
    assert service.find_or_create(session, HOUSE).id == stored.id


def test_a_pick_without_a_street_number_is_refused(session: Session) -> None:
    with pytest.raises(service.AddressNotFound, match="Enter a street number"):
        service.find_or_create(session, "College Park, MD", ORIGIN)

    assert session.scalar(select(func.count()).select_from(Building)) == 0
