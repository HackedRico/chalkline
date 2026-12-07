from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.buildings import service, sources
from app.buildings.models import Building
from app.buildings.testing import (
    HOUSE,
    HOUSE_WITHOUT_NOMINATIM_POLYGON,
    USA_STRUCTURES_CREDIT,
    nothing_is_mapped_nearby,
    osm_has_no_outline,
    recorded,
    used_for,
)
from conftest import (
    CENSUS_HOST,
    CENSUS_ROADS_HOST,
    MARYLAND_HOST,
    OVERPASS_HOST,
    OVERPASS_MIRROR_HOST,
    USA_STRUCTURES_HOST,
    FakeNetwork,
    answer,
    unreachable,
)


def test_unreachable_overpass_falls_back_to_a_named_rectangle(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)

    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert building.footprint == [[-6, 4.5], [6, 4.5], [6, -4.5], [-6, -4.5]]
    assert used_for(building, "Chalkline estimate")[0] == (
        "footprint as a 12 m by 9 m rectangle because Overpass could not be reached "
        "and USA Structures has no building for this address within 60 m"
    )
    assert building.levels == 2
    assert building.height_m == 6.4
    assert building.roof_shape == "gable"


def test_no_building_nearby_falls_back_to_a_named_rectangle(
    session: Session, network: FakeNetwork
) -> None:
    nothing_is_mapped_nearby(network)

    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert used_for(building, "Chalkline estimate")[0] == (
        "footprint as a 12 m by 9 m rectangle because "
        "OpenStreetMap has no building within 60 m "
        "and USA Structures has no building for this address within 60 m"
    )


def test_maryland_outage_leaves_year_and_area_null(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MARYLAND_HOST, answer(500))

    building = service.find_or_create(session, HOUSE)

    assert building.year_built is None
    assert building.living_area_sqft is None
    assert len(building.footprint) == 12


def test_rectangle_from_an_overpass_outage_is_replaced_on_the_next_lookup(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    during_outage = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)
    waiting_for = during_outage.unanswered
    network.override(OVERPASS_HOST, recorded)

    afterward = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)
    next_time = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert sources.OPENSTREETMAP.name in waiting_for
    assert afterward.id != during_outage.id
    assert afterward.is_final
    assert len(afterward.footprint) > 4
    assert used_for(afterward, "OpenStreetMap") == ["footprint, height and roof shape"]
    assert next_time.id == afterward.id
    assert session.scalar(select(func.count()).select_from(Building)) == 2


def test_a_replaced_rectangle_stays_as_it_was_for_whoever_uses_it(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    during_outage = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)
    rectangle = during_outage.footprint
    network.override(OVERPASS_HOST, recorded)

    service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)
    session.expire_all()

    assert service.get(session, during_outage.id).footprint == rectangle
    assert len(rectangle) == 4


def test_lookup_during_the_same_outage_keeps_the_building(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    first = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)
    footprint = first.footprint

    second = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert second.id == first.id
    assert second.footprint == footprint


def test_no_building_nearby_is_a_final_answer(
    session: Session, network: FakeNetwork
) -> None:
    nothing_is_mapped_nearby(network)
    first = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)
    lookups_before = len(network.requests)

    second = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert second.id == first.id
    assert network.hosts()[lookups_before:] == [CENSUS_HOST]


def test_year_and_area_missed_in_a_maryland_outage_arrive_on_the_next_lookup(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MARYLAND_HOST, unreachable)
    during_outage = service.find_or_create(session, HOUSE)
    year_during_outage = during_outage.year_built
    network.override(MARYLAND_HOST, recorded)

    afterward = service.find_or_create(session, HOUSE)

    assert afterward.id != during_outage.id
    assert year_during_outage is None
    assert (afterward.year_built, afterward.living_area_sqft) == (1918, 1712)


def test_street_side_missed_while_no_road_source_answered_arrives_on_the_next_lookup(
    session: Session, network: FakeNetwork
) -> None:
    network.override(OVERPASS_HOST, unreachable)
    network.override(OVERPASS_MIRROR_HOST, unreachable)
    network.override(CENSUS_ROADS_HOST, unreachable)
    during_outage = service.find_or_create(session, HOUSE)
    side_during_outage = during_outage.street_direction
    network.override(OVERPASS_HOST, recorded)

    afterward = service.find_or_create(session, HOUSE)

    assert side_during_outage is None
    assert afterward.street_direction is not None
    assert used_for(afterward, "OpenStreetMap roads") == ["which side faces the street"]


def test_outline_missed_in_a_usa_structures_outage_arrives_on_the_next_lookup(
    session: Session, network: FakeNetwork
) -> None:
    osm_has_no_outline(network)
    network.override(USA_STRUCTURES_HOST, answer(503))
    during_outage = service.find_or_create(session, HOUSE)
    estimates_during_outage = used_for(during_outage, "Chalkline estimate")
    network.override(USA_STRUCTURES_HOST, recorded)

    afterward = service.find_or_create(session, HOUSE)

    assert estimates_during_outage[0] == (
        "footprint as a 12 m by 9 m rectangle because "
        "OpenStreetMap has no building within 60 m "
        "and USA Structures did not answer"
    )
    assert afterward.id != during_outage.id
    assert used_for(afterward, USA_STRUCTURES_CREDIT)[0].startswith("footprint")
