import json

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.buildings import service, sources
from app.buildings.models import Building
from conftest import RECORDED, FakeNetwork, Handler

RESTAURANT = "7400 Baltimore Ave, College Park, MD"
HOUSE = "7403 Dartmouth Ave, College Park, MD"
CAMPUS = "4130 Campus Dr, College Park, MD"
HOUSE_WITHOUT_NOMINATIM_POLYGON = "7505 Princeton Ave, College Park, MD"

MAIN_OVERPASS = "overpass-api.de"
MIRROR_OVERPASS = "overpass.kumi.systems"


def recorded_overpass_body() -> str:
    path = next(RECORDED.glob(f"{MAIN_OVERPASS}-*.json"))
    return json.loads(path.read_text())["body"]


def respond(status: int, body: str = "") -> Handler:
    return lambda request: httpx.Response(status, text=body, request=request)


def unreachable(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectTimeout("timed out", request=request)


def used_for(building: Building, name: str) -> list[str]:
    return [entry["used_for"] for entry in building.sources if entry["name"] == name]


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
    assert used_for(building, "Dry Fit estimate") == [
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
    assert used_for(building, "Dry Fit estimate") == []


def test_same_matched_address_returns_the_same_building(
    session: Session, network: FakeNetwork
) -> None:
    first = service.find_or_create(session, HOUSE)
    lookups_before = len(network.requests)

    second = service.find_or_create(session, HOUSE)

    assert second.id == first.id
    assert session.scalar(select(func.count()).select_from(Building)) == 1
    assert network.hosts()[lookups_before:] == ["geocoding.geo.census.gov"]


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
    network.override("geocoding.geo.census.gov", unreachable)

    building = service.find_or_create(session, RESTAURANT)

    assert building.address.startswith("Raising Cane's, 7400, Baltimore Avenue")


def test_address_no_source_matches_is_rejected(
    session: Session, network: FakeNetwork
) -> None:
    network.override("nominatim.openstreetmap.org", respond(200, "[]"))

    with pytest.raises(service.AddressNotFound, match="street number and city"):
        service.find_or_create(session, CAMPUS)


def test_without_a_nominatim_polygon_overpass_finds_the_nearest_building(
    session: Session, network: FakeNetwork
) -> None:
    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert MIRROR_OVERPASS not in network.hosts()
    assert used_for(building, "OpenStreetMap") == ["footprint, height and roof shape"]
    assert building.sources[1]["url"] == "https://www.openstreetmap.org/way/613050344"
    assert building.height_m == 9.71


def test_overpass_mirror_answers_when_the_main_instance_is_busy(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, respond(502, "server at capacity"))
    network.override(MIRROR_OVERPASS, respond(200, recorded_overpass_body()))

    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert network.hosts().count(MIRROR_OVERPASS) == 1
    assert building.sources[1]["url"] == "https://www.openstreetmap.org/way/613050344"


def test_unreachable_overpass_falls_back_to_a_named_rectangle(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)

    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert building.footprint == [[-6, 4.5], [6, 4.5], [6, -4.5], [-6, -4.5]]
    assert used_for(building, "Dry Fit estimate")[0] == (
        "footprint as a 12 m by 9 m rectangle because Overpass could not be reached"
    )
    assert building.levels == 2
    assert building.height_m == 6.4
    assert building.roof_shape == "gable"


def test_no_building_nearby_falls_back_to_a_named_rectangle(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, respond(200, '{"elements": []}'))

    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert used_for(building, "Dry Fit estimate")[0] == (
        "footprint as a 12 m by 9 m rectangle because "
        "OpenStreetMap has no building within 60 m"
    )


def test_maryland_outage_leaves_year_and_area_null(
    session: Session, network: FakeNetwork
) -> None:
    network.override("opendata.maryland.gov", respond(500))

    building = service.find_or_create(session, HOUSE)

    assert building.year_built is None
    assert building.living_area_sqft is None
    assert len(building.footprint) == 12


def test_overpass_prefers_the_building_tagged_with_the_address() -> None:
    match = sources.CensusMatch(
        address="7503 PRINCETON AVE, COLLEGE PARK, MD, 20740",
        lon=-76.93,
        lat=38.98,
        house_number="7503",
        street_name="PRINCETON",
        zip_code="20740",
        state="MD",
    )
    near = square_building("way/1", {"addr:housenumber": "7501"}, east_m=0)
    tagged = square_building(
        "way/2",
        {"addr:housenumber": "7503", "addr:street": "Princeton Avenue"},
        east_m=40,
    )

    assert service.nearest_building([near, tagged], match, match) is tagged


def square_building(
    url: str, tags: dict[str, str], east_m: float
) -> sources.OsmBuilding:
    meters_per_degree = 111_195.08
    lon_scale = 0.777 * meters_per_degree
    corners = [(east_m, 0), (east_m + 10, 0), (east_m + 10, 10), (east_m, 10)]
    ring = [(-76.93 + e / lon_scale, 38.98 + n / meters_per_degree) for e, n in corners]
    return sources.OsmBuilding(url=url, ring=ring, tags=tags)
