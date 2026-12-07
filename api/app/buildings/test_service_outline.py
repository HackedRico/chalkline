import math
import threading

import httpx
import pytest
from sqlalchemy.orm import Session

from app.buildings import service
from app.buildings.geometry import (
    METERS_PER_DEGREE,
    to_east_north,
)
from app.buildings.testing import (
    CENSUS_ROADS_CREDIT,
    HOUSE,
    HOUSE_IN_A_NEW_SUBDIVISION,
    HOUSE_WITHOUT_NOMINATIM_POLYGON,
    MANUFACTURED_HOME,
    NO_FEATURES,
    OSM_CENTER_OF_THE_HOUSE,
    PICKED_BY_NEARNESS,
    RURAL_HOUSE,
    USA_STRUCTURES_CREDIT,
    area_m2,
    nothing_is_mapped_nearby,
    only_nominatim_matches,
    osm_has_no_outline,
    recorded,
    recorded_from_the_main_overpass,
    structures_body,
    used_for,
)
from conftest import (
    MARYLAND_HOST,
    NOMINATIM_HOST,
    OVERPASS_HOST,
    OVERPASS_MIRROR_HOST,
    USA_STRUCTURES_HOST,
    FakeNetwork,
    answer,
    structure,
    unreachable,
)


def test_place_nominatim_matches_at_a_house_number_is_accepted(
    session: Session, network: FakeNetwork
) -> None:
    only_nominatim_matches(
        network, place_rank=28, display_name="7505, Princeton Avenue, College Park"
    )
    nothing_is_mapped_nearby(network)
    network.override(USA_STRUCTURES_HOST, answer(200, NO_FEATURES))

    building = service.find_or_create(session, "7505 Princeton Ave, College Park")

    assert building.address == "7505, Princeton Avenue, College Park"


def test_without_a_nominatim_polygon_overpass_finds_the_nearest_building(
    session: Session, network: FakeNetwork
) -> None:
    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert OVERPASS_MIRROR_HOST not in network.hosts()
    assert used_for(building, "OpenStreetMap") == ["footprint, height and roof shape"]
    assert building.sources[1]["url"] == "https://www.openstreetmap.org/way/613050344"
    assert building.height_m == 9.71
    assert used_for(building, "Chalkline estimate")[0] == PICKED_BY_NEARNESS


def test_overpass_mirror_answers_when_the_main_instance_is_busy(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, answer(502, "server at capacity"))
    network.override(OVERPASS_MIRROR_HOST, recorded_from_the_main_overpass)

    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert building.sources[1]["url"] == "https://www.openstreetmap.org/way/613050344"
    assert building.street_direction is not None


def test_one_overpass_request_gives_both_the_outline_and_the_street(
    session: Session, network: FakeNetwork
) -> None:
    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert network.hosts().count(OVERPASS_HOST) == 1
    assert used_for(building, "OpenStreetMap") == ["footprint, height and roof shape"]
    assert used_for(building, "OpenStreetMap roads") == ["which side faces the street"]


def test_slow_overpass_does_not_hold_up_the_other_sources(
    session: Session, network: FakeNetwork
) -> None:
    others_asked = {
        host: threading.Event()
        for host in (NOMINATIM_HOST, USA_STRUCTURES_HOST, MARYLAND_HOST)
    }
    asked_while_overpass_worked: list[bool] = []

    def note_and_replay(request: httpx.Request) -> httpx.Response:
        others_asked[request.url.host].set()
        return recorded(request)

    def slow_overpass(request: httpx.Request) -> httpx.Response:
        asked_while_overpass_worked.extend(
            asked.wait(timeout=5) for asked in others_asked.values()
        )
        return recorded(request)

    for host in others_asked:
        network.override(host, note_and_replay)
    network.override(OVERPASS_HOST, slow_overpass)

    service.find_or_create(session, HOUSE)

    assert asked_while_overpass_worked == [True, True, True]


def test_house_osm_has_no_outline_for_gets_it_from_usa_structures(
    session: Session, network: FakeNetwork
) -> None:
    osm_has_no_outline(network)

    building = service.find_or_create(session, HOUSE)

    assert len(building.footprint) == 4
    assert building.sources[1] == {
        "name": USA_STRUCTURES_CREDIT,
        "url": "https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24",
        "license": "CC BY 4.0",
        "used_for": building.sources[1]["used_for"],
    }
    assert used_for(building, USA_STRUCTURES_CREDIT)[0].startswith("footprint")
    assert not any(
        use.startswith(("footprint", "building"))
        for use in used_for(building, "Chalkline estimate")
    )


def test_usa_structures_outline_is_the_house_with_the_address_not_the_nearest(
    session: Session, network: FakeNetwork
) -> None:
    osm_has_no_outline(network)

    building = service.find_or_create(session, HOUSE)

    lon, lat = OSM_CENTER_OF_THE_HOUSE
    assert building.lon == pytest.approx(lon, abs=5 / METERS_PER_DEGREE)
    assert building.lat == pytest.approx(lat, abs=5 / METERS_PER_DEGREE)


def test_structure_numbered_for_another_house_is_not_used(
    session: Session, network: FakeNetwork
) -> None:
    osm_has_no_outline(network)
    census_point = (-76.930669226443, 38.979307301809)
    neighbor = structure("7303 DARTMOUTH AVENUE", 5, 5, origin=census_point)

    def only_the_neighbor_is_near(request: httpx.Request) -> httpx.Response:
        numbered = "where" in request.url.params
        return answer(200, structures_body(*([] if numbered else [neighbor])))(request)

    network.override(USA_STRUCTURES_HOST, only_the_neighbor_is_near)

    building = service.find_or_create(session, HOUSE)

    assert used_for(building, USA_STRUCTURES_CREDIT) == []
    assert used_for(building, "Chalkline estimate")[0] == (
        "footprint as a 12 m by 9 m rectangle because "
        "OpenStreetMap has no building within 60 m "
        "and USA Structures has no building for this address within 60 m"
    )


def test_unaddressed_structure_at_the_address_point_gives_the_outline(
    session: Session, network: FakeNetwork
) -> None:
    osm_has_no_outline(network)
    census_point = (-76.930669226443, 38.979307301809)
    unaddressed = structure(None, 5, 5, side_m=8, origin=census_point)
    farther = structure(None, 30, 30, origin=census_point)

    def nothing_numbered(request: httpx.Request) -> httpx.Response:
        numbered = "where" in request.url.params
        found = [] if numbered else [farther, unaddressed]
        return answer(200, structures_body(*found))(request)

    network.override(USA_STRUCTURES_HOST, nothing_numbered)

    building = service.find_or_create(session, HOUSE)

    assert building.footprint == [[-4, 4], [4, 4], [4, -4], [-4, -4]]
    assert used_for(building, "Chalkline estimate")[0] == PICKED_BY_NEARNESS


def test_new_subdivision_house_osm_has_not_drawn_gets_the_structure_at_its_point(
    session: Session, network: FakeNetwork
) -> None:
    building = service.find_or_create(session, HOUSE_IN_A_NEW_SUBDIVISION)

    assert building.address == "25724 S 224TH PL, QUEEN CREEK, AZ, 85142"
    assert area_m2(building.footprint) == pytest.approx(409, abs=1)
    assert used_for(building, USA_STRUCTURES_CREDIT) == ["footprint"]
    assert used_for(building, "Chalkline estimate")[0] == PICKED_BY_NEARNESS
    assert used_for(building, "OpenStreetMap roads") == ["which side faces the street"]
    assert network.hosts().count(OVERPASS_MIRROR_HOST) == 1


def test_rural_house_is_found_by_its_address_a_kilometer_from_the_census_point(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    network.override(OVERPASS_MIRROR_HOST, unreachable)
    census_point = (-108.922563800024, 45.798490942134)

    building = service.find_or_create(session, RURAL_HOUSE)

    ((east_m, north_m),) = to_east_north([census_point], (building.lon, building.lat))
    assert math.hypot(east_m, north_m) == pytest.approx(1080, abs=20)
    assert area_m2(building.footprint) == pytest.approx(213, abs=1)
    assert used_for(building, USA_STRUCTURES_CREDIT) == ["footprint and building type"]
    assert PICKED_BY_NEARNESS not in used_for(building, "Chalkline estimate")
    assert building.street_direction == [0.168, -0.9858]
    assert used_for(building, CENSUS_ROADS_CREDIT) == ["which side faces the street"]


def test_manufactured_home_outside_maryland_has_one_level(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    network.override(OVERPASS_MIRROR_HOST, unreachable)

    building = service.find_or_create(session, MANUFACTURED_HOME)

    assert (building.levels, building.height_m, building.roof_shape) == (
        1,
        3.2,
        "gable",
    )
    assert area_m2(building.footprint) == pytest.approx(151, abs=1)
    assert used_for(building, USA_STRUCTURES_CREDIT) == ["footprint and building type"]
    assert used_for(building, "Chalkline estimate")[0] == (
        "levels as 1 for a manufactured home"
    )
    assert building.street_direction == [1.0, -0.0]
