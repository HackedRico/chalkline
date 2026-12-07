import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.buildings import service, sources
from app.buildings.models import Building
from app.buildings.testing import (
    CAMPUS,
    CENSUS_HAS_NO_MATCH,
    HOUSE,
    NEW_HOUSE,
    RESTAURANT,
    only_nominatim_matches,
    used_for,
)
from conftest import (
    CENSUS_HOST,
    MARYLAND_HOST,
    NOMINATIM_HOST,
    OVERPASS_HOST,
    FakeNetwork,
    answer,
    unreachable,
)


def test_restaurant_gets_its_osm_footprint_and_tags(session: Session) -> None:
    building = service.find_or_create(session, RESTAURANT)

    assert building.address == "7400 BALTIMORE AVE, COLLEGE PARK, MD, 20740"
    assert len(building.footprint) == 9
    assert building.height_m == 3.45
    assert building.levels == 1
    assert building.roof_shape == "flat"
    assert building.year_built is None
    assert building.living_area_sqft is None
    assert used_for(building, "US Census Geocoder") == ["address match and coordinates"]
    assert used_for(building, "OpenStreetMap") == ["footprint and height"]
    assert used_for(building, "Chalkline estimate") == [
        "levels from height at 3.2 m per level",
        "roof shape gable for a house and flat otherwise",
    ]


def test_house_gets_year_area_and_levels_from_maryland(session: Session) -> None:
    building = service.find_or_create(session, HOUSE)

    assert building.year_built == 1918
    assert building.living_area_sqft == 1712
    assert building.levels == 2
    assert building.height_m == 8.93
    assert building.roof_shape == "gable"
    assert used_for(building, "Maryland Real Property Assessments") == [
        "levels, year built and living area"
    ]
    assert used_for(building, "Chalkline estimate") == []


def test_same_matched_address_returns_the_same_building(
    session: Session, network: FakeNetwork
) -> None:
    first = service.find_or_create(session, HOUSE)
    lookups_before = len(network.requests)

    second = service.find_or_create(session, HOUSE)

    assert second.id == first.id
    assert session.scalar(select(func.count()).select_from(Building)) == 1
    assert network.hosts()[lookups_before:] == [CENSUS_HOST]


def test_two_first_lookups_at_once_return_the_same_building(
    session: Session, network: FakeNetwork
) -> None:
    rivals: list[Building] = []

    def rival_saves_first(request: httpx.Request) -> httpx.Response:
        network.override(MARYLAND_HOST, answer(200, []))
        with Session(session.get_bind(), expire_on_commit=False) as rival_session:
            rivals.append(service.find_or_create(rival_session, HOUSE))
        return answer(200, [])(request)

    network.override(MARYLAND_HOST, rival_saves_first)

    building = service.find_or_create(session, HOUSE)

    assert [rival.id for rival in rivals] == [building.id]
    assert session.scalar(select(func.count()).select_from(Building)) == 1


def test_census_miss_falls_back_to_nominatim(session: Session) -> None:
    building = service.find_or_create(session, CAMPUS)

    assert building.address.startswith("Hornbake Library, 4130, Campus Drive")
    assert len(building.footprint) == 21
    assert used_for(building, "OpenStreetMap Nominatim") == [
        "address match and coordinates"
    ]


def test_census_outage_falls_back_to_nominatim(
    session: Session, network: FakeNetwork
) -> None:
    network.override(CENSUS_HOST, unreachable)

    building = service.find_or_create(session, RESTAURANT)

    assert building.address.startswith("Raising Cane's, 7400, Baltimore Avenue")
    assert building.unanswered == [sources.CENSUS.name]


def test_address_no_source_matches_is_rejected(
    session: Session, network: FakeNetwork
) -> None:
    network.override(NOMINATIM_HOST, answer(200, []))

    with pytest.raises(service.AddressNotFound, match="street number and city"):
        service.find_or_create(session, CAMPUS)


def test_street_without_a_known_number_is_rejected_and_names_the_street(
    session: Session, network: FakeNetwork
) -> None:
    only_nominatim_matches(
        network,
        place_rank=26,
        display_name="Baltimore Avenue, Lakeland, College Park, Maryland, 20742",
    )

    with pytest.raises(service.AddressNotFound) as rejected:
        service.find_or_create(session, "Baltimore Ave, College Park, MD")

    assert str(rejected.value) == (
        "The address services know Baltimore Avenue, Lakeland, College Park "
        "but not a building at this street number. Add the street number or check it."
    )
    assert session.scalar(select(func.count()).select_from(Building)) == 0
    assert OVERPASS_HOST not in network.hosts()


def test_city_alone_is_rejected_and_asks_for_a_street_address(
    session: Session, network: FakeNetwork
) -> None:
    only_nominatim_matches(
        network,
        place_rank=16,
        display_name="College Park, Prince George's County, Maryland, United States",
    )

    with pytest.raises(service.AddressNotFound) as rejected:
        service.find_or_create(session, "College Park, MD")

    assert str(rejected.value) == (
        "This matched College Park, Prince George's County, Maryland, "
        "which is an area and not a building. Enter a street number and street name."
    )
    assert rejected.value.near is None


def test_street_match_gives_the_point_to_pick_the_building_near(
    session: Session, network: FakeNetwork
) -> None:
    only_nominatim_matches(network, place_rank=26, display_name="Baltimore Avenue")

    with pytest.raises(service.AddressNotFound) as rejected:
        service.find_or_create(session, "9915 Baltimore Ave, College Park, MD")

    assert rejected.value.near == service.Near(-76.9378, 38.9897, "street")


def test_street_without_a_number_gives_no_point_to_pick_near(
    session: Session, network: FakeNetwork
) -> None:
    only_nominatim_matches(network, place_rank=26, display_name="Baltimore Avenue")

    with pytest.raises(service.AddressNotFound) as rejected:
        service.find_or_create(session, "Baltimore Ave, College Park, MD")

    assert rejected.value.near is None


def test_address_nobody_matches_gives_the_point_of_its_town(
    session: Session, network: FakeNetwork
) -> None:
    town = {
        "lat": "38.9807",
        "lon": "-76.9369",
        "display_name": "College Park, Prince George's County, Maryland, 20740",
        "category": "boundary",
        "type": "administrative",
        "osm_type": "relation",
        "osm_id": 2,
        "place_rank": 16,
    }

    def only_the_town_is_known(request: httpx.Request) -> httpx.Response:
        hits = [town] if request.url.params["q"] == "College Park, MD 20740" else []
        return answer(200, hits)(request)

    network.override(CENSUS_HOST, answer(200, CENSUS_HAS_NO_MATCH))
    network.override(NOMINATIM_HOST, only_the_town_is_known)

    with pytest.raises(service.AddressNotFound, match="street number and city") as no:
        service.find_or_create(session, NEW_HOUSE)

    assert no.value.near == service.Near(-76.9369, 38.9807, "area")
