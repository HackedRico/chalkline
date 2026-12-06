import math
import re
from collections.abc import Sequence

from app.buildings import sources
from app.buildings.geometry import (
    LonLat,
    distance_to_ring,
    nearest_point_on_line,
    signed_area,
    to_east_north,
    unit_xz,
)
from app.buildings.survey import StreetSide

LARGEST_HOUSE_M2 = 700.0
ORDINAL = re.compile(r"^(\d+)(ST|ND|RD|TH)$")
STREET_KINDS = frozenset(
    {
        "residential",
        "living_street",
        "unclassified",
        "tertiary",
        "tertiary_link",
        "secondary",
        "secondary_link",
        "primary",
        "primary_link",
        "trunk",
        "trunk_link",
        "road",
    }
)


def addressed_structure(
    structures: list[sources.Structure], census: sources.CensusMatch | None
) -> sources.Structure | None:
    return max(
        (structure for structure in structures if _names_address(structure, census)),
        key=lambda structure: (
            structure.occupancy_class == sources.RESIDENTIAL,
            not _is_too_large_for_a_house(structure),
            _area_m2(structure),
        ),
        default=None,
    )


def _is_too_large_for_a_house(structure: sources.Structure) -> bool:
    return (
        structure.occupancy in sources.HOUSE_OCCUPANCIES
        and _area_m2(structure) > LARGEST_HOUSE_M2
    )


def nearest_structure(
    candidates: list[sources.Structure], spot: LonLat, within_m: float
) -> sources.Structure | None:
    reaches = [
        (distance_to_ring((0.0, 0.0), to_east_north(structure.ring, spot)), structure)
        for structure in candidates
    ]
    distance, nearest = min(
        reaches, key=lambda reach: reach[0], default=(math.inf, None)
    )
    return nearest if distance <= within_m else None


def _area_m2(structure: sources.Structure) -> float:
    return abs(signed_area(to_east_north(structure.ring, structure.ring[0])))


def _names_address(
    structure: sources.Structure, census: sources.CensusMatch | None
) -> bool:
    if census is None or structure.address is None:
        return False
    number, _, street = structure.address.partition(" ")
    return number == census.house_number and _is_named(street, census)


def has_another_number(
    structure: sources.Structure, census: sources.CensusMatch | None
) -> bool:
    if census is None or structure.address is None:
        return False
    return structure.address.partition(" ")[0] != census.house_number


def nearest_building(
    candidates: list[sources.OsmBuilding],
    match: sources.AddressMatch,
    census: sources.CensusMatch | None,
) -> sources.OsmBuilding:
    return min(
        candidates,
        key=lambda building: (
            not has_address(building, census),
            distance_m(building, match),
        ),
    )


def street_side(
    roads: Sequence[sources.OsmRoad | sources.CensusRoad],
    origin: LonLat,
    census: sources.CensusMatch | None,
) -> StreetSide | None:
    if not roads:
        return None
    reaches = [
        (road, nearest_point_on_line((0.0, 0.0), to_east_north(road.line, origin)))
        for road in roads
    ]
    road, nearest = min(
        reaches,
        key=lambda reach: (
            not _is_named(_road_name(reach[0]), census),
            not _is_street(reach[0]),
            math.hypot(*reach[1]),
        ),
    )
    direction = unit_xz(nearest)
    if direction is None:
        return None
    return StreetSide(direction=direction, road_url=road.url)


def _road_name(road: sources.OsmRoad | sources.CensusRoad) -> str:
    if isinstance(road, sources.CensusRoad):
        return road.name
    return road.tags.get("name", "")


def _is_street(road: sources.OsmRoad | sources.CensusRoad) -> bool:
    if isinstance(road, sources.CensusRoad):
        return road.is_street
    return road.tags.get("highway") in STREET_KINDS


def has_address(
    building: sources.OsmBuilding, census: sources.CensusMatch | None
) -> bool:
    return (
        census is not None
        and building.tags.get("addr:housenumber") == census.house_number
        and _is_named(building.tags.get("addr:street", ""), census)
    )


def _is_named(osm_street: str, census: sources.CensusMatch | None) -> bool:
    if census is None:
        return False
    named = _street_words(census.street_name)
    return bool(named) and named <= _street_words(osm_street)


def _street_words(street: str) -> frozenset[str]:
    return frozenset(ORDINAL.sub(r"\1", word) for word in street.upper().split())


def distance_m(building: sources.OsmBuilding, match: sources.AddressMatch) -> float:
    origin = (match.lon, match.lat)
    return distance_to_ring((0.0, 0.0), to_east_north(building.ring, origin))
