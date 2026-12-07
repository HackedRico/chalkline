import httpx

from app.buildings import sources
from app.buildings.geometry import (
    signed_area,
    to_lon_lat,
)
from app.buildings.models import Building
from app.shared.recorded_http import ReplayTransport
from conftest import (
    CENSUS_HOST,
    CENSUS_ROADS_HOST,
    NOMINATIM_HOST,
    ORIGIN,
    OVERPASS_HOST,
    RECORDED,
    FakeNetwork,
    answer,
)

RESTAURANT = "7400 Baltimore Ave, College Park, MD"
HOUSE = "7403 Dartmouth Ave, College Park, MD"
CAMPUS = "4130 Campus Dr, College Park, MD"
NEW_HOUSE = "25 New Meadow Ln, College Park, MD 20740"
HOUSE_WITHOUT_NOMINATIM_POLYGON = "7505 Princeton Ave, College Park, MD"
HOUSE_IN_A_NEW_SUBDIVISION = "25724 S 224th Pl, Queen Creek, AZ 85142"
RURAL_HOUSE = "397 Coles Rd, Molt, MT 59057"
MANUFACTURED_HOME = "2158 S Mariposa Rd, Apache Junction, AZ 85119"
CENSUS_HAS_NO_MATCH = {"result": {"addressMatches": []}}
USA_STRUCTURES_CREDIT = "FEMA and ORNL USA Structures"
CENSUS_ROADS_CREDIT = "US Census TIGERweb roads"
NOTHING_MAPPED = {"elements": []}
PICKED_BY_NEARNESS = (
    "building as the one nearest the address point "
    "because no source names this address on a building"
)
NO_FEATURES = {"type": "FeatureCollection", "features": []}
CONTRACTOR_PICK = "Contractor's pick on the aerial photo"
PICKED_LOCATION = (
    "location and building, because no address service knows this street number"
)
OSM_CENTER_OF_THE_HOUSE = (-76.930314, 38.9796805)
NAIP_CREDIT = "USGS, USDA, The National Map: Orthoimagery"


def recorded(request: httpx.Request) -> httpx.Response:
    return ReplayTransport(RECORDED).handle_request(request)


def recorded_from_the_main_overpass(request: httpx.Request) -> httpx.Response:
    return recorded(
        httpx.Request("POST", sources.OVERPASS_URLS[0], content=request.content)
    )


def structures_body(*structures: sources.Structure) -> dict:
    return {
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


def osm_has_no_outline(network: FakeNetwork) -> None:
    network.override(NOMINATIM_HOST, answer(200, []))
    nothing_is_mapped_nearby(network)


def nothing_is_mapped_nearby(network: FakeNetwork) -> None:
    network.override(OVERPASS_HOST, answer(200, NOTHING_MAPPED))
    network.override(CENSUS_ROADS_HOST, answer(200, NO_FEATURES))


def overpass_answers(network: FakeNetwork, *ways: dict) -> None:
    network.override(OVERPASS_HOST, answer(200, {"elements": list(ways)}))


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
    network.override(CENSUS_HOST, answer(200, CENSUS_HAS_NO_MATCH))
    network.override(NOMINATIM_HOST, answer(200, [hit]))


def way(way_id: int, tags: dict[str, str], line: list[tuple[float, float]]) -> dict:
    return {
        "type": "way",
        "id": way_id,
        "tags": tags,
        "geometry": [{"lon": lon, "lat": lat} for lon, lat in line],
    }


def used_for(building: Building, name: str) -> list[str]:
    return [entry["used_for"] for entry in building.sources if entry["name"] == name]


def area_m2(footprint: list[list[float]]) -> float:
    return abs(signed_area([(x, z) for x, z in footprint]))
