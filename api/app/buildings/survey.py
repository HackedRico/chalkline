import dataclasses
import logging
import math
import re
from dataclasses import dataclass
from typing import TypeGuard

from app.buildings import sources
from app.buildings.geometry import (
    XZ,
    DegenerateFootprint,
    LocalFootprint,
    localize,
    rectangle,
)
from app.buildings.models import Building

logger = logging.getLogger(__name__)

METERS_PER_LEVEL = 3.2
SMALL_BUILDING_M2 = 250.0
FALLBACK_WIDTH_M = 12.0
FALLBACK_DEPTH_M = 9.0
FEET_TO_METERS = 0.3048
HOUSE_TYPES = frozenset(
    {
        "house",
        "detached",
        "semidetached_house",
        "terrace",
        "bungalow",
        "residential",
        "cabin",
        "farm",
    }
)
UNTYPED_BUILDING = frozenset({None, "yes"})
HALL_TYPES = frozenset(
    {
        "church",
        "cathedral",
        "chapel",
        "mosque",
        "synagogue",
        "temple",
        "warehouse",
        "industrial",
        "hangar",
        "barn",
        "farm_auxiliary",
        "greenhouse",
        "sports_hall",
        "stadium",
        "grandstand",
        "garage",
        "garages",
        "shed",
    }
)
HOUSE_ONE_LEVEL_BELOW_M = 3.7
HOUSE_TWO_LEVELS_BELOW_M = 8.0
ROOF_SHAPES = {
    "gabled": "gable",
    "gambrel": "gable",
    "saltbox": "gable",
    "hipped": "hip",
    "half-hipped": "hip",
    "pyramidal": "hip",
    "mansard": "hip",
    "flat": "flat",
    "skillion": "flat",
}
LEVELS_TAG = re.compile(r"^\s*(\d+(?:\.\d+)?)")
HEIGHT_TAG = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*(m|ft|')?\s*$")
OSM_LICENSE = "ODbL 1.0"


@dataclass(frozen=True)
class MissingBuilding:
    reason: str


@dataclass(frozen=True)
class StreetSide:
    direction: XZ
    road_url: str


@dataclass(frozen=True)
class Source:
    name: str
    url: str | None
    license: str | None


CENSUS = Source(
    "US Census Geocoder", "https://geocoding.geo.census.gov", "Public domain"
)
NOMINATIM = Source(
    "OpenStreetMap Nominatim", "https://nominatim.openstreetmap.org", OSM_LICENSE
)
MARYLAND = Source(
    "Maryland Real Property Assessments",
    "https://opendata.maryland.gov/d/ed4q-f8tm",
    "Public domain",
)
NAIP = Source(
    "USGS, USDA, The National Map: Orthoimagery",
    "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer",
    "Public domain",
)
USA_STRUCTURES = Source(
    "FEMA and ORNL USA Structures",
    "https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24",
    "CC BY 4.0",
)
NSI = Source(
    "USACE National Structure Inventory",
    "https://www.hec.usace.army.mil/confluence/nsi",
    "Public domain",
)
ESTIMATE = Source("Chalkline estimate", None, None)
CONTRACTOR_PICK = Source("Contractor's pick on the aerial photo", None, None)
OSM_ROADS = Source("OpenStreetMap roads", None, OSM_LICENSE)
CENSUS_ROADS = Source("US Census TIGERweb roads", None, "Public domain")


class Credits:
    def __init__(self, osm: Source) -> None:
        self._osm = osm
        self._uses: dict[Source, list[str]] = {}

    def add(self, source: Source, use: str) -> None:
        self._uses.setdefault(source, []).append(use)

    def add_osm(self, use: str) -> None:
        self.add(self._osm, use)

    def entries(self) -> list[dict[str, str | None]]:
        return [
            _entry(source, used_for)
            for source, uses in self._uses.items()
            for used_for in (uses if source == ESTIMATE else [_join(uses)])
        ]


def describe(
    match: sources.AddressMatch,
    osm: sources.OsmBuilding | MissingBuilding,
    assessment: sources.Assessment | None,
    geocoder: Source,
    structure: sources.Structure | None = None,
    picked_by_nearness: bool = False,
    inventory: sources.InventoryPoint | None = None,
) -> Building:
    osm_url = osm.url if isinstance(osm, sources.OsmBuilding) else None
    credits = Credits(osm=Source("OpenStreetMap", osm_url, OSM_LICENSE))
    credits.add(geocoder, _what_located_it(geocoder))
    tags = osm.tags if isinstance(osm, sources.OsmBuilding) else {}
    footprint = _footprint(match, osm, structure, credits, picked_by_nearness)
    house = _looks_like_house(
        tags.get("building"), assessment, footprint.area_m2, structure, credits
    )
    tagged_height = _parse_height(tags.get("height"))
    measured_height = _measured_height(structure)
    levels = _levels(
        tags,
        tagged_height,
        assessment,
        house,
        credits,
        structure,
        measured_height,
        inventory,
    )
    year_built = assessment.year_built if assessment else None
    living_area_sqft = assessment.living_area_sqft if assessment else None
    if year_built is not None:
        credits.add(MARYLAND, "year built")
    if living_area_sqft is not None:
        credits.add(MARYLAND, "living area")
    return Building(
        address=match.address,
        lat=round(footprint.lat, 7),
        lon=round(footprint.lon, 7),
        footprint=[list(point) for point in footprint.ring],
        levels=levels,
        height_m=_height(tagged_height, levels, credits, measured_height),
        roof_shape=_roof_shape(tags, house, credits),
        year_built=year_built,
        living_area_sqft=living_area_sqft,
        sources=credits.entries(),
    )


def _what_located_it(geocoder: Source) -> str:
    if geocoder == CONTRACTOR_PICK:
        return (
            "location and building, because no address service knows this street number"
        )
    return "address match and coordinates"


def face_street(
    building: Building, side: StreetSide, roads: Source = OSM_ROADS
) -> None:
    road = dataclasses.replace(roads, url=side.road_url)
    building.street_direction = list(side.direction)
    building.sources = [
        *building.sources,
        _entry(road, "which side faces the street"),
    ]


def credit_aerial(building: Building) -> None:
    building.has_aerial = True
    building.sources = [
        *building.sources,
        _entry(NAIP, "aerial photo of the site"),
    ]


def _footprint(
    match: sources.AddressMatch,
    osm: sources.OsmBuilding | MissingBuilding,
    structure: sources.Structure | None,
    credits: Credits,
    picked_by_nearness: bool,
) -> LocalFootprint:
    reason = osm.reason if isinstance(osm, MissingBuilding) else ""
    if isinstance(osm, sources.OsmBuilding):
        try:
            footprint = localize(osm.ring)
        except DegenerateFootprint as error:
            logger.warning("Footprint of %s is unusable: %s", osm.url, error)
            reason = "the OpenStreetMap footprint has no area"
        else:
            credits.add_osm("footprint")
            _credit_the_pick(credits, picked_by_nearness)
            return footprint
    if structure is not None:
        try:
            footprint = localize(structure.ring)
        except DegenerateFootprint as error:
            logger.warning("A USA Structures footprint is unusable: %s", error)
            reason = f"{reason} and the USA Structures footprint has no area"
        else:
            credits.add(USA_STRUCTURES, "footprint")
            _credit_the_pick(credits, picked_by_nearness)
            return footprint
    credits.add(
        ESTIMATE,
        f"footprint as a {FALLBACK_WIDTH_M:g} m by {FALLBACK_DEPTH_M:g} m "
        f"rectangle because {reason}",
    )
    return LocalFootprint(
        lat=match.lat,
        lon=match.lon,
        ring=rectangle(FALLBACK_WIDTH_M, FALLBACK_DEPTH_M),
        area_m2=FALLBACK_WIDTH_M * FALLBACK_DEPTH_M,
    )


def _credit_the_pick(credits: Credits, picked_by_nearness: bool) -> None:
    if picked_by_nearness:
        credits.add(
            ESTIMATE,
            "building as the one nearest the address point "
            "because no source names this address on a building",
        )


def _levels(
    tags: dict[str, str],
    tagged_height: float | None,
    assessment: sources.Assessment | None,
    house: bool,
    credits: Credits,
    structure: sources.Structure | None = None,
    measured_height: float | None = None,
    inventory: sources.InventoryPoint | None = None,
) -> int:
    tagged_levels = _parse_levels(tags.get("building:levels"))
    if tagged_levels is not None:
        credits.add_osm("levels")
        return tagged_levels
    if assessment is not None and assessment.levels is not None:
        credits.add(MARYLAND, "levels")
        return assessment.levels
    if inventory is not None:
        credits.add(NSI, "levels")
        return inventory.stories
    if structure is not None and structure.occupancy == sources.MANUFACTURED_HOME:
        credits.add(ESTIMATE, "levels as 1 for a manufactured home")
        return 1
    if _is_hall(tags.get("building"), structure):
        credits.add(ESTIMATE, "levels as 1 for a church, hall, plant or warehouse")
        return 1
    if house and measured_height is not None:
        credits.add(
            ESTIMATE,
            f"levels from height for a house, 1 under {HOUSE_ONE_LEVEL_BELOW_M:g} m "
            f"and 2 under {HOUSE_TWO_LEVELS_BELOW_M:g} m",
        )
        return _house_levels(measured_height)
    height = tagged_height if tagged_height is not None else measured_height
    if height is not None:
        credits.add(ESTIMATE, f"levels from height at {METERS_PER_LEVEL:g} m per level")
        return max(1, round(height / METERS_PER_LEVEL))
    credits.add(ESTIMATE, "levels as 2 for a house and 1 otherwise")
    return 2 if house else 1


def _house_levels(measured_height: float) -> int:
    if measured_height < HOUSE_ONE_LEVEL_BELOW_M:
        return 1
    return 2 if measured_height < HOUSE_TWO_LEVELS_BELOW_M else 3


def _height(
    tagged_height: float | None,
    levels: int,
    credits: Credits,
    measured_height: float | None = None,
) -> float:
    if tagged_height is not None:
        credits.add_osm("height")
        return tagged_height
    if measured_height is not None:
        credits.add(USA_STRUCTURES, "height")
        return measured_height
    credits.add(ESTIMATE, f"height from levels at {METERS_PER_LEVEL:g} m per level")
    return round(levels * METERS_PER_LEVEL, 2)


def _measured_height(structure: sources.Structure | None) -> float | None:
    if structure is None or structure.height_m is None or structure.height_m <= 0:
        return None
    return round(structure.height_m, 2)


def _roof_shape(tags: dict[str, str], house: bool, credits: Credits) -> str:
    tagged_shape = ROOF_SHAPES.get(tags.get("roof:shape", ""))
    if tagged_shape is not None:
        credits.add_osm("roof shape")
        return tagged_shape
    credits.add(ESTIMATE, "roof shape gable for a house and flat otherwise")
    return "gable" if house else "flat"


def _looks_like_house(
    building_type: str | None,
    assessment: sources.Assessment | None,
    area_m2: float,
    structure: sources.Structure | None,
    credits: Credits,
) -> bool:
    if assessment is not None:
        return assessment.is_dwelling
    if building_type in HOUSE_TYPES:
        return True
    if building_type not in UNTYPED_BUILDING:
        return False
    small = area_m2 < SMALL_BUILDING_M2
    if not _is_classified(structure):
        return small
    credits.add(USA_STRUCTURES, "building type")
    return structure.occupancy_class == sources.RESIDENTIAL and (
        structure.occupancy in sources.HOUSE_OCCUPANCIES or small
    )


def _is_hall(building_type: str | None, structure: sources.Structure | None) -> bool:
    if building_type not in UNTYPED_BUILDING:
        return building_type in HALL_TYPES
    return _is_classified(structure) and (
        structure.occupancy_class in sources.HALL_OCCUPANCY_CLASSES
        or structure.occupancy in sources.HALL_OCCUPANCIES
    )


def _is_classified(structure: sources.Structure | None) -> TypeGuard[sources.Structure]:
    return structure is not None and structure.occupancy_class not in (
        None,
        sources.UNCLASSIFIED,
    )


def _parse_levels(tag: str | None) -> int | None:
    found = LEVELS_TAG.match(tag or "")
    return max(1, math.ceil(float(found[1]))) if found else None


def _parse_height(tag: str | None) -> float | None:
    found = HEIGHT_TAG.match(tag or "")
    if found is None:
        return None
    value = float(found[1])
    if value <= 0:
        return None
    in_feet = found[2] in ("ft", "'")
    return round(value * FEET_TO_METERS if in_feet else value, 2)


def _entry(source: Source, used_for: str) -> dict[str, str | None]:
    return {
        "name": source.name,
        "url": source.url,
        "license": source.license,
        "used_for": used_for,
    }


def _join(uses: list[str]) -> str:
    if len(uses) == 1:
        return uses[0]
    return f"{', '.join(uses[:-1])} and {uses[-1]}"
