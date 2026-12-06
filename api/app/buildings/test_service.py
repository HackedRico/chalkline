import dataclasses
import json
import math
import threading
from urllib.parse import unquote_plus

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.buildings import service, sources
from app.buildings.geometry import (
    METERS_PER_DEGREE,
    signed_area,
    to_east_north,
    to_lon_lat,
)
from app.buildings.models import Building
from app.buildings.survey import StreetSide
from app.shared.recorded_http import ReplayTransport
from conftest import RECORDED, FakeNetwork, Handler

RESTAURANT = "7400 Baltimore Ave, College Park, MD"
HOUSE = "7403 Dartmouth Ave, College Park, MD"
CAMPUS = "4130 Campus Dr, College Park, MD"
NEW_HOUSE = "25 New Meadow Ln, College Park, MD 20740"
HOUSE_WITHOUT_NOMINATIM_POLYGON = "7505 Princeton Ave, College Park, MD"
HOUSE_IN_A_NEW_SUBDIVISION = "25724 S 224th Pl, Queen Creek, AZ 85142"
RURAL_HOUSE = "397 Coles Rd, Molt, MT 59057"
MANUFACTURED_HOME = "2158 S Mariposa Rd, Apache Junction, AZ 85119"

CENSUS_HOST = "geocoding.geo.census.gov"
CENSUS_HAS_NO_MATCH = '{"result": {"addressMatches": []}}'
MAIN_OVERPASS = "overpass-api.de"
MIRROR_OVERPASS = "overpass.kumi.systems"
NAIP_HOST = "imagery.nationalmap.gov"
MARYLAND_HOST = "opendata.maryland.gov"
NOMINATIM_HOST = "nominatim.openstreetmap.org"
USA_STRUCTURES_HOST = "services2.arcgis.com"
USA_STRUCTURES_CREDIT = "FEMA and ORNL USA Structures"
CENSUS_ROADS_HOST = "tigerweb.geo.census.gov"
CENSUS_ROADS_CREDIT = "US Census TIGERweb roads"
NSI_HOST = "nsi.sec.usace.army.mil"
NSI_CREDIT = "USACE National Structure Inventory"
NOTHING_MAPPED = '{"elements": []}'
PICKED_BY_NEARNESS = (
    "building as the one nearest the address point "
    "because no source names this address on a building"
)
NO_FEATURES = '{"type": "FeatureCollection", "features": []}'
CONTRACTOR_PICK = "Contractor's pick on the aerial photo"
PICKED_LOCATION = (
    "location and building, because no address service knows this street number"
)
OSM_CENTER_OF_THE_HOUSE = (-76.930314, 38.9796805)
NAIP_CREDIT = "USGS, USDA, The National Map: Orthoimagery"
JPEG = b"\xff\xd8\xff\xe0 aerial"
ORIGIN = (-76.93, 38.98)
PRINCETON = sources.CensusMatch(
    address="7503 PRINCETON AVE, COLLEGE PARK, MD, 20740",
    lon=-76.93,
    lat=38.98,
    house_number="7503",
    street_name="PRINCETON",
    zip_code="20740",
    state="MD",
)


def respond(status: int, body: str = "") -> Handler:
    return lambda request: httpx.Response(status, text=body, request=request)


def unreachable(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectTimeout("timed out", request=request)


def recorded(request: httpx.Request) -> httpx.Response:
    return ReplayTransport(RECORDED).handle_request(request)


def recorded_from_the_main_overpass(request: httpx.Request) -> httpx.Response:
    return recorded(
        httpx.Request("POST", sources.OVERPASS_URLS[0], content=request.content)
    )


def structure(
    address: str | None,
    east_m: float,
    north_m: float,
    side_m: float = 10,
    occupancy_class: str = "Residential",
    origin: tuple[float, float] = ORIGIN,
) -> sources.Structure:
    corners = [
        (east_m, north_m),
        (east_m + side_m, north_m),
        (east_m + side_m, north_m + side_m),
        (east_m, north_m + side_m),
    ]
    return sources.Structure(
        ring=[to_lon_lat(corner, origin) for corner in corners],
        address=address,
        occupancy_class=occupancy_class,
        occupancy=None,
        height_m=None,
    )


def structures_body(*structures: sources.Structure) -> str:
    return json.dumps(
        {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "geometry": {
                        "type": "Polygon",
                        "coordinates": [[*found.ring, found.ring[0]]],
                    },
                    "properties": {
                        "PROP_ADDR": found.address,
                        "OCC_CLS": found.occupancy_class,
                        "PRIM_OCC": found.occupancy,
                        "HEIGHT": found.height_m,
                    },
                }
                for found in structures
            ],
        }
    )


def osm_has_no_outline(network: FakeNetwork) -> None:
    network.override(NOMINATIM_HOST, respond(200, "[]"))
    nothing_is_mapped_nearby(network)


def nothing_is_mapped_nearby(network: FakeNetwork) -> None:
    network.override(MAIN_OVERPASS, respond(200, NOTHING_MAPPED))
    network.override(CENSUS_ROADS_HOST, respond(200, NO_FEATURES))


def overpass_answers(network: FakeNetwork, *ways: dict) -> None:
    network.override(MAIN_OVERPASS, respond(200, json.dumps({"elements": list(ways)})))


def square_way(way_id: int, east_m: float, north_m: float, side_m: float = 10) -> dict:
    corners = [
        (east_m, north_m),
        (east_m + side_m, north_m),
        (east_m + side_m, north_m + side_m),
        (east_m, north_m + side_m),
        (east_m, north_m),
    ]
    ring = [to_lon_lat(corner, ORIGIN) for corner in corners]
    return way(way_id, {"building": "house"}, ring)


def only_nominatim_matches(
    network: FakeNetwork, place_rank: int, display_name: str
) -> None:
    hit = {
        "lat": "38.9897",
        "lon": "-76.9378",
        "display_name": display_name,
        "category": "highway",
        "type": "primary",
        "osm_type": "way",
        "osm_id": 1,
        "place_rank": place_rank,
    }
    network.override(CENSUS_HOST, respond(200, CENSUS_HAS_NO_MATCH))
    network.override(NOMINATIM_HOST, respond(200, json.dumps([hit])))


def photo(request: httpx.Request) -> httpx.Response:
    return httpx.Response(
        200, content=JPEG, headers={"content-type": "image/jpeg"}, request=request
    )


def way(way_id: int, tags: dict[str, str], line: list[tuple[float, float]]) -> dict:
    return {
        "type": "way",
        "id": way_id,
        "tags": tags,
        "geometry": [{"lon": lon, "lat": lat} for lon, lat in line],
    }


def road(
    way: int, kind: str, name: str | None, line: list[tuple[float, float]]
) -> sources.OsmRoad:
    tags = {"highway": kind} | ({"name": name} if name else {})
    return sources.OsmRoad(
        url=f"https://www.openstreetmap.org/way/{way}",
        line=[to_lon_lat(point, ORIGIN) for point in line],
        tags=tags,
    )


def census_road(
    name: str, line: list[tuple[float, float]], is_street: bool = True
) -> sources.CensusRoad:
    return sources.CensusRoad(
        url="https://roads.test/8",
        line=[to_lon_lat(point, ORIGIN) for point in line],
        name=name,
        is_street=is_street,
    )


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
    assert network.hosts()[lookups_before:] == ["geocoding.geo.census.gov"]


def test_two_first_lookups_at_once_return_the_same_building(
    session: Session, network: FakeNetwork
) -> None:
    rivals: list[Building] = []

    def rival_saves_first(request: httpx.Request) -> httpx.Response:
        network.override(MARYLAND_HOST, respond(200, "[]"))
        with Session(session.get_bind(), expire_on_commit=False) as rival_session:
            rivals.append(service.find_or_create(rival_session, HOUSE))
        return respond(200, "[]")(request)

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
    network.override("geocoding.geo.census.gov", unreachable)

    building = service.find_or_create(session, RESTAURANT)

    assert building.address.startswith("Raising Cane's, 7400, Baltimore Avenue")


def test_address_no_source_matches_is_rejected(
    session: Session, network: FakeNetwork
) -> None:
    network.override("nominatim.openstreetmap.org", respond(200, "[]"))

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
    assert MAIN_OVERPASS not in network.hosts()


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
        return respond(200, json.dumps(hits))(request)

    network.override(CENSUS_HOST, respond(200, CENSUS_HAS_NO_MATCH))
    network.override(NOMINATIM_HOST, only_the_town_is_known)

    with pytest.raises(service.AddressNotFound, match="street number and city") as no:
        service.find_or_create(session, NEW_HOUSE)

    assert no.value.near == service.Near(-76.9369, 38.9807, "area")


def test_picked_spot_builds_the_building_under_the_click(
    session: Session, network: FakeNetwork
) -> None:
    neighbor = square_way(2, east_m=20, north_m=-5)
    clicked = square_way(1, east_m=-5, north_m=-5)
    network.override(USA_STRUCTURES_HOST, respond(200, NO_FEATURES))
    network.override(CENSUS_ROADS_HOST, respond(200, NO_FEATURES))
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
    network.override(
        USA_STRUCTURES_HOST, respond(200, structures_body(under_the_click))
    )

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
    network.override(USA_STRUCTURES_HOST, respond(200, NO_FEATURES))
    network.override(CENSUS_ROADS_HOST, respond(200, NO_FEATURES))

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
    network.override(USA_STRUCTURES_HOST, respond(200, NO_FEATURES))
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
    network.override(USA_STRUCTURES_HOST, respond(200, NO_FEATURES))

    picked = service.find_or_create(session, stored.address, ORIGIN)

    assert picked.id != stored.id
    session.refresh(stored)
    assert stored.footprint == footprint_before
    assert service.find_or_create(session, HOUSE).id == stored.id


def test_a_pick_without_a_street_number_is_refused(session: Session) -> None:
    with pytest.raises(service.AddressNotFound, match="Enter a street number"):
        service.find_or_create(session, "College Park, MD", ORIGIN)

    assert session.scalar(select(func.count()).select_from(Building)) == 0


def test_place_nominatim_matches_at_a_house_number_is_accepted(
    session: Session, network: FakeNetwork
) -> None:
    only_nominatim_matches(
        network, place_rank=28, display_name="7505, Princeton Avenue, College Park"
    )
    nothing_is_mapped_nearby(network)
    network.override(USA_STRUCTURES_HOST, respond(200, NO_FEATURES))

    building = service.find_or_create(session, "7505 Princeton Ave, College Park")

    assert building.address == "7505, Princeton Avenue, College Park"


def test_without_a_nominatim_polygon_overpass_finds_the_nearest_building(
    session: Session, network: FakeNetwork
) -> None:
    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert MIRROR_OVERPASS not in network.hosts()
    assert used_for(building, "OpenStreetMap") == ["footprint, height and roof shape"]
    assert building.sources[1]["url"] == "https://www.openstreetmap.org/way/613050344"
    assert building.height_m == 9.71
    assert used_for(building, "Chalkline estimate")[0] == PICKED_BY_NEARNESS


def test_overpass_mirror_answers_when_the_main_instance_is_busy(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, respond(502, "server at capacity"))
    network.override(MIRROR_OVERPASS, recorded_from_the_main_overpass)

    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert building.sources[1]["url"] == "https://www.openstreetmap.org/way/613050344"
    assert building.street_direction is not None


def test_one_overpass_request_gives_both_the_outline_and_the_street(
    session: Session, network: FakeNetwork
) -> None:
    building = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert network.hosts().count(MAIN_OVERPASS) == 1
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
    network.override(MAIN_OVERPASS, slow_overpass)

    service.find_or_create(session, HOUSE)

    assert asked_while_overpass_worked == [True, True, True]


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
        return respond(200, json.dumps(body))(request)

    network.override(NOMINATIM_HOST, respond(200, "[]"))
    network.override(USA_STRUCTURES_HOST, respond(200, structures_body(far_house)))
    network.override(
        MAIN_OVERPASS,
        respond(200, json.dumps({"elements": [street_by_the_address_point]})),
    )
    network.override(CENSUS_ROADS_HOST, census_local_roads)

    building = service.find_or_create(session, HOUSE)

    assert building.street_direction == pytest.approx([1, 0], abs=0.01)
    assert used_for(building, CENSUS_ROADS_CREDIT) == ["which side faces the street"]
    assert network.hosts().count(MAIN_OVERPASS) == 1


def test_unreachable_overpass_falls_back_to_a_named_rectangle(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)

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
    network.override("opendata.maryland.gov", respond(500))

    building = service.find_or_create(session, HOUSE)

    assert building.year_built is None
    assert building.living_area_sqft is None
    assert len(building.footprint) == 12


def test_rectangle_from_an_overpass_outage_is_replaced_on_the_next_lookup(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)
    during_outage = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)
    rectangle = during_outage.footprint
    network.override(MAIN_OVERPASS, recorded)

    afterward = service.find_or_create(session, HOUSE_WITHOUT_NOMINATIM_POLYGON)

    assert afterward.id == during_outage.id
    assert len(rectangle) == 4
    assert len(afterward.footprint) > 4
    assert used_for(afterward, "OpenStreetMap") == ["footprint, height and roof shape"]
    assert session.scalar(select(func.count()).select_from(Building)) == 1


def test_lookup_during_the_same_outage_keeps_the_building(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)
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
    assert network.hosts()[lookups_before:] == ["geocoding.geo.census.gov"]


def test_year_and_area_missed_in_a_maryland_outage_arrive_on_the_next_lookup(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MARYLAND_HOST, unreachable)
    during_outage = service.find_or_create(session, HOUSE)
    year_during_outage = during_outage.year_built
    network.override(MARYLAND_HOST, recorded)

    afterward = service.find_or_create(session, HOUSE)

    assert afterward.id == during_outage.id
    assert year_during_outage is None
    assert (afterward.year_built, afterward.living_area_sqft) == (1918, 1712)


def test_street_side_missed_while_no_road_source_answered_arrives_on_the_next_lookup(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)
    network.override(MIRROR_OVERPASS, unreachable)
    network.override(CENSUS_ROADS_HOST, unreachable)
    during_outage = service.find_or_create(session, HOUSE)
    side_during_outage = during_outage.street_direction
    network.override(MAIN_OVERPASS, recorded)

    afterward = service.find_or_create(session, HOUSE)

    assert side_during_outage is None
    assert afterward.street_direction is not None
    assert used_for(afterward, "OpenStreetMap roads") == ["which side faces the street"]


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
        return respond(200, structures_body(*([] if numbered else [neighbor])))(request)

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
        return respond(200, structures_body(*found))(request)

    network.override(USA_STRUCTURES_HOST, nothing_numbered)

    building = service.find_or_create(session, HOUSE)

    assert building.footprint == [[-4, 4], [4, 4], [4, -4], [-4, -4]]
    assert used_for(building, "Chalkline estimate")[0] == PICKED_BY_NEARNESS


def test_outline_missed_in_a_usa_structures_outage_arrives_on_the_next_lookup(
    session: Session, network: FakeNetwork
) -> None:
    osm_has_no_outline(network)
    network.override(USA_STRUCTURES_HOST, respond(503))
    during_outage = service.find_or_create(session, HOUSE)
    estimates_during_outage = used_for(during_outage, "Chalkline estimate")
    network.override(USA_STRUCTURES_HOST, recorded)

    afterward = service.find_or_create(session, HOUSE)

    assert estimates_during_outage[0] == (
        "footprint as a 12 m by 9 m rectangle because "
        "OpenStreetMap has no building within 60 m "
        "and USA Structures did not answer"
    )
    assert afterward.id == during_outage.id
    assert used_for(afterward, USA_STRUCTURES_CREDIT)[0].startswith("footprint")


def area_m2(footprint: list[list[float]]) -> float:
    return abs(signed_area([(x, z) for x, z in footprint]))


def test_new_subdivision_house_osm_has_not_drawn_gets_the_structure_at_its_point(
    session: Session, network: FakeNetwork
) -> None:
    building = service.find_or_create(session, HOUSE_IN_A_NEW_SUBDIVISION)

    assert building.address == "25724 S 224TH PL, QUEEN CREEK, AZ, 85142"
    assert area_m2(building.footprint) == pytest.approx(409, abs=1)
    assert used_for(building, USA_STRUCTURES_CREDIT) == ["footprint"]
    assert used_for(building, "Chalkline estimate")[0] == PICKED_BY_NEARNESS
    assert used_for(building, "OpenStreetMap roads") == ["which side faces the street"]
    assert network.hosts().count(MIRROR_OVERPASS) == 1


def test_rural_house_is_found_by_its_address_a_kilometer_from_the_census_point(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)
    network.override(MIRROR_OVERPASS, unreachable)
    census_point = (-108.922563800024, 45.798490942134)

    building = service.find_or_create(session, RURAL_HOUSE)

    ((east_m, north_m),) = to_east_north([census_point], (building.lon, building.lat))
    assert math.hypot(east_m, north_m) == pytest.approx(1080, abs=20)
    assert area_m2(building.footprint) == pytest.approx(213, abs=1)
    assert used_for(building, USA_STRUCTURES_CREDIT) == ["footprint and building type"]
    assert PICKED_BY_NEARNESS not in used_for(building, "Chalkline estimate")
    assert building.street_direction == [0.168, -0.9858]
    assert used_for(building, CENSUS_ROADS_CREDIT) == ["which side faces the street"]


def test_house_outside_maryland_gets_its_levels_from_the_structure_inventory(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)
    network.override(MIRROR_OVERPASS, unreachable)

    building = service.find_or_create(session, MANUFACTURED_HOME)

    assert building.address.endswith(", AZ, 85119")
    assert building.levels == 1
    assert used_for(building, NSI_CREDIT) == ["levels"]
    assert building.year_built is None
    assert building.unanswered == ["Overpass"]


def test_manufactured_home_has_one_level_while_the_structure_inventory_is_down(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)
    network.override(MIRROR_OVERPASS, unreachable)
    network.override(NSI_HOST, respond(503))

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
    assert building.unanswered == ["Overpass", NSI_CREDIT]


def test_inventory_point_nearest_the_middle_of_the_footprint_is_used() -> None:
    footprint = structure(None, 0, 0, side_m=20).ring
    at_the_edge = sources.InventoryPoint(to_lon_lat((1, 1), ORIGIN), stories=1)
    in_the_middle = sources.InventoryPoint(to_lon_lat((10, 11), ORIGIN), stories=3)
    next_door = sources.InventoryPoint(to_lon_lat((25, 10), ORIGIN), stories=2)

    assert (
        service.inventory_inside([at_the_edge, next_door, in_the_middle], footprint)
        is in_the_middle
    )


def test_inventory_point_outside_the_footprint_is_not_used() -> None:
    footprint = structure(None, 0, 0, side_m=20).ring
    next_door = sources.InventoryPoint(to_lon_lat((22, 10), ORIGIN), stories=2)

    assert service.inventory_inside([next_door], footprint) is None


def test_structure_with_the_address_wins_over_same_number_on_other_streets() -> None:
    other_street = structure("7503 COLUMBIA AVENUE", 0, 0, side_m=30)
    garage = structure("7503 PRINCETON AVENUE", 100, 0, side_m=6)
    house = structure("7503 PRINCETON AVENUE", 110, 0, side_m=10)
    shop = structure("7503 PRINCETON AVENUE", 130, 0, 20, occupancy_class="Commercial")

    found = service.addressed_structure([other_street, garage, house, shop], PRINCETON)

    assert found is house


@pytest.mark.parametrize(
    ("census_street", "structure_address"),
    [
        ("MIRANDA WOODS", "7503 MIRANDA WOODS LANE"),
        ("5TH", "7503 5 AVENUE"),
        ("65", "7503 US HIGHWAY 65"),
    ],
)
def test_street_names_match_across_spellings(
    census_street: str, structure_address: str
) -> None:
    census = dataclasses.replace(PRINCETON, street_name=census_street)
    found = structure(structure_address, 0, 0)

    assert service.addressed_structure([found], census) is found


def test_barn_at_the_address_does_not_win_over_the_house() -> None:
    barn = dataclasses.replace(
        structure("7503 PRINCETON AVENUE", 0, 0, side_m=34),
        occupancy="Single Family Dwelling",
    )
    house = dataclasses.replace(
        structure("7503 PRINCETON AVENUE", 100, 0, side_m=12),
        occupancy="Single Family Dwelling",
    )

    assert service.addressed_structure([barn, house], PRINCETON) is house


def test_large_apartment_building_at_the_address_wins_over_its_shed() -> None:
    apartments = dataclasses.replace(
        structure("7503 PRINCETON AVENUE", 0, 0, side_m=34),
        occupancy="Multi - Family Dwelling",
    )
    shed = dataclasses.replace(
        structure("7503 PRINCETON AVENUE", 100, 0, side_m=4),
        occupancy="Multi - Family Dwelling",
    )

    assert service.addressed_structure([shed, apartments], PRINCETON) is apartments


def test_no_structure_has_the_address() -> None:
    neighbor = structure("7501 PRINCETON AVENUE", 0, 0)
    unaddressed = structure(None, 20, 0)

    assert service.addressed_structure([neighbor, unaddressed], PRINCETON) is None


def test_overpass_prefers_the_building_tagged_with_the_address() -> None:
    match = PRINCETON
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
    network.override(MAIN_OVERPASS, unreachable)
    network.override(MIRROR_OVERPASS, unreachable)
    network.override(CENSUS_ROADS_HOST, unreachable)

    building = service.find_or_create(session, HOUSE)

    assert building.street_direction is None
    assert used_for(building, "OpenStreetMap roads") == []
    assert len(building.footprint) == 12


def test_street_side_comes_from_census_roads_while_overpass_is_down(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)
    network.override(MIRROR_OVERPASS, unreachable)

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
    network.override(MAIN_OVERPASS, unreachable)
    network.override(MIRROR_OVERPASS, unreachable)
    during_outage = service.find_or_create(session, HOUSE)
    credit_during_outage = used_for(during_outage, CENSUS_ROADS_CREDIT)
    network.override(MAIN_OVERPASS, recorded)

    afterward = service.find_or_create(session, HOUSE)

    assert credit_during_outage == ["which side faces the street"]
    assert used_for(afterward, CENSUS_ROADS_CREDIT) == []
    assert used_for(afterward, "OpenStreetMap roads") == ["which side faces the street"]


def test_census_road_named_in_the_address_outranks_a_nearer_one() -> None:
    nearer = census_road("Knox Rd", [(-50, 12), (50, 12)])
    named = census_road("Princeton Ave", [(30, -50), (30, 50)])
    alley = census_road("Princeton Ave", [(5, -50), (5, 50)], is_street=False)

    side = service.street_side([nearer, alley, named], ORIGIN, PRINCETON)

    assert side == StreetSide(direction=(1, 0), road_url="https://roads.test/8")


def test_street_named_in_the_address_outranks_a_nearer_street() -> None:
    nearer = road(1, "residential", "Knox Road", [(-50, 12), (50, 12)])
    named = road(2, "residential", "Princeton Avenue", [(30, -50), (30, 50)])

    side = service.street_side([nearer, named], ORIGIN, PRINCETON)

    assert side == StreetSide(
        direction=(1, 0), road_url="https://www.openstreetmap.org/way/2"
    )


def test_nearest_street_outranks_a_nearer_path_or_driveway() -> None:
    footway = road(1, "footway", None, [(-50, 5), (50, 5)])
    driveway = road(2, "service", None, [(8, -50), (8, 50)])
    street = road(3, "residential", "Knox Road", [(-50, -20), (50, -20)])

    side = service.street_side([footway, driveway, street], ORIGIN, census=None)

    assert side == StreetSide(
        direction=(0, 1), road_url="https://www.openstreetmap.org/way/3"
    )


def test_a_path_gives_the_street_side_when_no_street_is_near() -> None:
    footway = road(1, "footway", None, [(-50, 5), (50, 5)])

    side = service.street_side([footway], ORIGIN, census=None)

    assert side is not None
    assert side.direction == (0, -1)


def test_no_road_nearby_leaves_the_street_side_unknown() -> None:
    assert service.street_side([], ORIGIN, PRINCETON) is None


def test_lookup_does_not_wait_for_the_aerial_photo(
    session: Session, network: FakeNetwork
) -> None:
    building = service.find_or_create(session, HOUSE)

    assert NAIP_HOST not in network.hosts()
    assert building.aerial_url == f"/api/buildings/{building.id}/aerial.jpg"


def test_aerial_photo_covers_a_square_around_the_building_and_is_credited(
    session: Session, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, photo)
    building = service.find_or_create(session, HOUSE)

    jpeg = service.aerial_jpeg(session, building.id)

    assert jpeg == JPEG
    assert used_for(building, NAIP_CREDIT) == ["aerial photo of the site"]
    bbox = network.requests[-1].url.params["bbox"]
    west, south, east, north = (float(degrees) for degrees in bbox.split(","))
    assert (west + east) / 2 == pytest.approx(building.lon, abs=1e-6)
    assert (south + north) / 2 == pytest.approx(building.lat, abs=1e-6)
    assert (north - south) * METERS_PER_DEGREE == pytest.approx(
        service.AERIAL_SIDE_M, abs=0.1
    )


def test_aerial_photo_is_fetched_once(session: Session, network: FakeNetwork) -> None:
    network.override(NAIP_HOST, photo)
    building = service.find_or_create(session, HOUSE)
    service.aerial_jpeg(session, building.id)
    network.override(NAIP_HOST, unreachable)

    assert service.aerial_jpeg(session, building.id) == JPEG
    assert network.hosts().count(NAIP_HOST) == 1


def test_photo_missed_in_an_imagery_outage_arrives_on_the_next_request(
    session: Session, network: FakeNetwork
) -> None:
    network.override(NAIP_HOST, respond(504))
    building = service.find_or_create(session, HOUSE)
    with pytest.raises(service.SourcesUnavailable, match="Try again in a minute"):
        service.aerial_jpeg(session, building.id)
    credit_during_outage = used_for(building, NAIP_CREDIT)
    network.override(NAIP_HOST, photo)

    assert service.aerial_jpeg(session, building.id) == JPEG
    assert credit_during_outage == []
    assert used_for(building, NAIP_CREDIT) == ["aerial photo of the site"]


def test_unknown_building_has_no_aerial_photo(session: Session) -> None:
    assert service.aerial_jpeg(session, "b_nope00") is None
