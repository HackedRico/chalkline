import httpx
import pytest
from sqlalchemy.orm import Session

from app.buildings import service
from app.buildings.geometry import to_lon_lat
from app.buildings.testing import (
    CAMPUS,
    CENSUS_ROADS_CREDIT,
    HOUSE,
    RESTAURANT,
    recorded,
    structures_body,
    used_for,
    way,
)
from conftest import (
    CENSUS_ROADS_HOST,
    NOMINATIM_HOST,
    OVERPASS_HOST,
    OVERPASS_MIRROR_HOST,
    USA_STRUCTURES_HOST,
    FakeNetwork,
    answer,
    structure,
    unreachable,
)


def test_building_far_from_the_address_point_faces_the_street_beside_it(
    session: Session, network: FakeNetwork
) -> None:
    census_point = (-76.930669226443, 38.979307301809)
    far_house = structure("7403 DARTMOUTH AVENUE", 400, 0, origin=census_point)
    street_by_the_address_point = way(
        7,
        {"highway": "residential", "name": "Dartmouth Avenue"},
        [to_lon_lat(end, census_point) for end in [(-10, -200), (-10, 200)]],
    )
    street_east_of_the_house = {
        "type": "Feature",
        "geometry": {
            "type": "LineString",
            "coordinates": [
                to_lon_lat(end, census_point) for end in [(435, -50), (435, 60)]
            ],
        },
        "properties": {"NAME": "Dartmouth Ave", "MTFCC": "S1400"},
    }

    def census_local_roads(request: httpx.Request) -> httpx.Response:
        local = request.url.path.endswith("/8/query")
        features = [street_east_of_the_house] if local else []
        body = {"type": "FeatureCollection", "features": features}
        return answer(200, body)(request)

    network.override(NOMINATIM_HOST, answer(200, []))
    network.override(USA_STRUCTURES_HOST, answer(200, structures_body(far_house)))
    network.override(
        OVERPASS_HOST,
        answer(200, {"elements": [street_by_the_address_point]}),
    )
    network.override(CENSUS_ROADS_HOST, census_local_roads)

    building = service.find_or_create(session, HOUSE)

    assert building.street_direction == pytest.approx([1, 0], abs=0.01)
    assert used_for(building, CENSUS_ROADS_CREDIT) == ["which side faces the street"]
    assert network.hosts().count(OVERPASS_HOST) == 1


def test_sample_house_faces_its_street_to_the_west(session: Session) -> None:
    building = service.find_or_create(session, HOUSE)

    assert building.street_direction is not None
    x, z = building.street_direction
    assert x < -0.9
    assert abs(z) < 0.45
    assert used_for(building, "OpenStreetMap roads") == ["which side faces the street"]


def test_restaurant_faces_the_avenue_in_its_address(session: Session) -> None:
    building = service.find_or_create(session, RESTAURANT)

    assert building.street_direction == [1.0, -0.0076]
    assert building.sources[-1] == {
        "name": "OpenStreetMap roads",
        "url": "https://www.openstreetmap.org/way/699897713",
        "license": "ODbL 1.0",
        "used_for": "which side faces the street",
    }


def test_without_a_census_match_the_nearest_street_gives_the_side(
    session: Session,
) -> None:
    building = service.find_or_create(session, CAMPUS)

    assert building.street_direction == [0.0102, 0.9999]


def test_street_side_is_unknown_when_no_road_source_answers(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    network.override(OVERPASS_MIRROR_HOST, unreachable)
    network.override(CENSUS_ROADS_HOST, unreachable)

    building = service.find_or_create(session, HOUSE)

    assert building.street_direction is None
    assert used_for(building, "OpenStreetMap roads") == []
    assert len(building.footprint) == 12


def test_street_side_comes_from_census_roads_while_overpass_is_down(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    network.override(OVERPASS_MIRROR_HOST, unreachable)

    building = service.find_or_create(session, HOUSE)

    assert building.street_direction is not None
    x, z = building.street_direction
    assert x < -0.9
    assert abs(z) < 0.45
    assert building.sources[-1] == {
        "name": CENSUS_ROADS_CREDIT,
        "url": (
            "https://tigerweb.geo.census.gov/arcgis/rest/services"
            "/TIGERweb/Transportation/MapServer/8"
        ),
        "license": "Public domain",
        "used_for": "which side faces the street",
    }


def test_street_side_from_census_roads_gives_way_to_openstreetmap_on_the_next_lookup(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    network.override(OVERPASS_MIRROR_HOST, unreachable)
    during_outage = service.find_or_create(session, HOUSE)
    credit_during_outage = used_for(during_outage, CENSUS_ROADS_CREDIT)
    network.override(OVERPASS_HOST, recorded)

    afterward = service.find_or_create(session, HOUSE)

    assert credit_during_outage == ["which side faces the street"]
    assert used_for(afterward, CENSUS_ROADS_CREDIT) == []
    assert used_for(afterward, "OpenStreetMap roads") == ["which side faces the street"]
