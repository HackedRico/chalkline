import dataclasses
import logging
import math
import re
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

import httpx
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.buildings import sources
from app.buildings.geometry import (
    LonLat,
    distance_to_ring,
    nearest_point_on_line,
    signed_area,
    square_around,
    to_east_north,
    unit_xz,
)
from app.buildings.models import Building, BuildingAerial
from app.buildings.schemas import Address, BuildingRead, PickedPoint
from app.buildings.survey import (
    CENSUS,
    CENSUS_ROADS,
    CONTRACTOR_PICK,
    MARYLAND,
    NOMINATIM,
    NSI,
    USA_STRUCTURES,
    MissingBuilding,
    Source,
    StreetSide,
    credit_aerial,
    describe,
    face_street,
)

__all__ = [
    "Address",
    "AddressNotFound",
    "Building",
    "BuildingRead",
    "Near",
    "PickedPoint",
    "SourcesUnavailable",
    "aerial_jpeg",
    "find_or_create",
    "get",
]

logger = logging.getLogger(__name__)

NEARBY_BUILDING_RADIUS_M = 60
PICK_REACH_M = 15
PICK_DECIMALS = 6
NOMINATIM_AGREEMENT_M = 150.0
ADDRESSED_STRUCTURE_RADIUS_M = 2000
SAME_BUILDING_M = 5.0
LARGEST_HOUSE_M2 = 700.0
ORDINAL = re.compile(r"^(\d+)(ST|ND|RD|TH)$")
PLACE_NAME_PARTS = 3
NEARBY_ROAD_RADIUS_M = 120
ROADS_ASKED_WITHIN_M = 250
SOURCES_ASKED_AT_ONCE = 4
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
AERIAL_SIDE_M = 200.0
AERIAL_SIZE_PX = 1536
OVERPASS = "Overpass"
SURVEYED_FIELDS = (
    "lat",
    "lon",
    "footprint",
    "levels",
    "height_m",
    "roof_shape",
    "year_built",
    "living_area_sqft",
    "street_direction",
    "sources",
    "unanswered",
)


@dataclasses.dataclass(frozen=True)
class Near:
    lon: float
    lat: float
    pinpoints: Literal["street", "area"]


class AddressNotFound(LookupError):
    def __init__(self, message: str, near: Near | None = None) -> None:
        super().__init__(message)
        self.near = near


@dataclasses.dataclass(frozen=True)
class PickedSpot(sources.AddressMatch):
    pass


type Located = sources.CensusMatch | sources.NominatimMatch | PickedSpot


class SourcesUnavailable(RuntimeError):
    pass


@dataclasses.dataclass(frozen=True)
class Replies:
    nominatim: sources.NominatimMatch | None
    nearby: sources.OsmNearby | sources.NoAnswer
    numbered: list[sources.Structure] | sources.NoAnswer | None = None
    assessment: sources.Assessment | sources.NoAnswer | None = None


def find_or_create(
    session: Session, address: str, picked: LonLat | None = None
) -> Building:
    if picked is not None:
        return _placed(session, address, picked)
    with sources.open_client() as client:
        census_reply = sources.census_match(client, address)
        match = _answered(census_reply) or _nominatim_match(
            client, address, census_reply
        )
        known = _find(session, match.address)
        if known is not None and known.is_final:
            return known
        building = _survey(client, match, _ask(client, address, match))
        if isinstance(census_reply, sources.NoAnswer):
            building.unanswered = [*building.unanswered, CENSUS.name]
    if known is not None:
        return _improved(session, known, building)
    return _saved(session, building)


def _placed(session: Session, address: str, picked: LonLat) -> Building:
    if not _has_street_number(address):
        raise AddressNotFound(
            "Enter a street number and street name before picking the building."
        )
    lon, lat = (round(degrees, PICK_DECIMALS) for degrees in picked)
    spot = PickedSpot(address=address, lon=lon, lat=lat)
    with sources.open_client() as client:
        building = _survey(client, spot, _ask(client, address, spot))
    building.picked = True
    session.add(building)
    session.commit()
    return building


def get(session: Session, building_id: str) -> Building | None:
    return session.get(Building, building_id)


def aerial_jpeg(session: Session, building_id: str) -> bytes | None:
    building = get(session, building_id)
    if building is None:
        return None
    stored = session.scalar(
        select(BuildingAerial.jpeg).where(BuildingAerial.building_id == building_id)
    )
    if stored is not None:
        return stored
    with sources.open_client() as client:
        jpeg = sources.naip_aerial(
            client,
            *square_around((building.lon, building.lat), AERIAL_SIDE_M),
            AERIAL_SIZE_PX,
        )
    if isinstance(jpeg, sources.NoAnswer):
        raise SourcesUnavailable(
            "The aerial photo service did not answer. Try again in a minute."
        )
    credit_aerial(building)
    session.add(BuildingAerial(building_id=building.id, jpeg=jpeg))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
    return jpeg


def _answered[T](reply: T | sources.NoAnswer) -> T | None:
    return None if isinstance(reply, sources.NoAnswer) else reply


def _find(session: Session, matched_address: str) -> Building | None:
    return session.scalar(
        select(Building).where(
            Building.address == matched_address, Building.picked.is_(False)
        )
    )


def _saved(session: Session, building: Building) -> Building:
    session.add(building)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        saved_meanwhile = _find(session, building.address)
        if saved_meanwhile is None:
            raise
        return saved_meanwhile
    return building


def _improved(session: Session, known: Building, fresh: Building) -> Building:
    if len(fresh.unanswered) >= len(known.unanswered):
        return known
    if known.has_aerial and (fresh.lat, fresh.lon) == (known.lat, known.lon):
        credit_aerial(fresh)
    else:
        known.has_aerial = False
        session.execute(
            delete(BuildingAerial).where(BuildingAerial.building_id == known.id)
        )
    for field in SURVEYED_FIELDS:
        setattr(known, field, getattr(fresh, field))
    session.commit()
    return known


def _nominatim_match(
    client: httpx.Client,
    address: str,
    census_reply: sources.CensusMatch | sources.NoAnswer | None,
) -> sources.NominatimMatch:
    reply = sources.nominatim_search(client, address)
    if isinstance(reply, sources.NominatimMatch):
        if reply.pinpoints == "address":
            return reply
        near = Near(reply.lon, reply.lat, reply.pinpoints)
        raise AddressNotFound(
            _what_to_add(reply), near if _has_street_number(address) else None
        )
    if isinstance(census_reply, sources.NoAnswer) or isinstance(
        reply, sources.NoAnswer
    ):
        raise SourcesUnavailable(
            "The address lookup services did not answer. Try again in a minute."
        )
    raise AddressNotFound(
        "No source matched this address. Check the street number and city.",
        _town_around(client, address),
    )


def _has_street_number(address: str) -> bool:
    return address.lstrip()[:1].isdigit()


def _town_around(client: httpx.Client, address: str) -> Near | None:
    _, _, town = address.partition(",")
    if not _has_street_number(address) or not town.strip():
        return None
    reply = sources.nominatim_search(client, town.strip())
    if not isinstance(reply, sources.NominatimMatch):
        return None
    return Near(reply.lon, reply.lat, "area")


def _what_to_add(match: sources.NominatimMatch) -> str:
    place = ", ".join(match.address.split(", ")[:PLACE_NAME_PARTS])
    if match.pinpoints == "street":
        return (
            f"The address services know {place} but not a building at this "
            "street number. Add the street number or check it."
        )
    return (
        f"This matched {place}, which is an area and not a building. "
        "Enter a street number and street name."
    )


def _ask(client: httpx.Client, address: str, match: Located) -> Replies:
    around_the_match = (
        client,
        match.lon,
        match.lat,
        _reach_m(match),
        ROADS_ASKED_WITHIN_M,
    )
    if isinstance(match, sources.NominatimMatch):
        return Replies(match, sources.overpass_nearby(*around_the_match))
    if isinstance(match, PickedSpot):
        return Replies(None, sources.overpass_nearby(*around_the_match))
    with ThreadPoolExecutor(max_workers=SOURCES_ASKED_AT_ONCE) as at_once:
        nominatim = at_once.submit(sources.nominatim_search, client, address)
        nearby = at_once.submit(sources.overpass_nearby, *around_the_match)
        numbered = at_once.submit(
            sources.usa_structures,
            client,
            match.lon,
            match.lat,
            ADDRESSED_STRUCTURE_RADIUS_M,
            match.house_number,
        )
        assessment = at_once.submit(sources.maryland_assessment, client, match)
    return Replies(
        _answered(nominatim.result()),
        nearby.result(),
        numbered.result(),
        assessment.result(),
    )


def _reach_m(match: sources.AddressMatch) -> int:
    return PICK_REACH_M if isinstance(match, PickedSpot) else NEARBY_BUILDING_RADIUS_M


def _located_by(match: Located) -> Source:
    match match:
        case sources.CensusMatch():
            return CENSUS
        case sources.NominatimMatch():
            return NOMINATIM
        case PickedSpot():
            return CONTRACTOR_PICK


def _survey(client: httpx.Client, match: Located, replies: Replies) -> Building:
    census = match if isinstance(match, sources.CensusMatch) else None
    addressed = addressed_structure(_answered(replies.numbered) or [], census)
    osm_reply = _osm_building(match, census, replies, addressed)
    osm = (
        MissingBuilding("Overpass could not be reached")
        if isinstance(osm_reply, sources.NoAnswer)
        else osm_reply
    )
    structure_reply = _structure(client, match, census, osm, addressed)
    structure = _answered(structure_reply)
    if isinstance(osm, MissingBuilding) and structure is None:
        osm = MissingBuilding(
            f"{osm.reason} and {_why_no_structure(structure_reply, _reach_m(match))}"
        )
    ring = _chosen_ring(osm, structure)
    inventory_reply = sources.nsi_structures(client, ring) if ring else None
    building = describe(
        match,
        osm,
        _answered(replies.assessment),
        geocoder=_located_by(match),
        structure=structure,
        picked_by_nearness=addressed is None
        and not isinstance(match, PickedSpot)
        and _is_nearest_guess(osm, structure, census, replies.nominatim),
        inventory=inventory_inside(_answered(inventory_reply) or [], ring),
    )
    spot = (building.lon, building.lat)
    osm_roads = _roads_near(spot, match, _answered(replies.nearby))
    census_roads = None
    side = street_side(osm_roads, spot, census)
    if side is not None:
        face_street(building, side)
    else:
        census_roads = sources.census_roads(client, *spot, NEARBY_ROAD_RADIUS_M)
        side = street_side(_answered(census_roads) or [], spot, census)
        if side is not None:
            face_street(building, side, CENSUS_ROADS)
    asked = {
        OVERPASS: (replies.nearby,),
        USA_STRUCTURES.name: (replies.numbered, structure_reply),
        MARYLAND.name: (replies.assessment,),
        NSI.name: (inventory_reply,),
        CENSUS_ROADS.name: (census_roads,),
    }
    building.unanswered = [
        source
        for source, answers in asked.items()
        if any(isinstance(answer, sources.NoAnswer) for answer in answers)
    ]
    return building


def _roads_near(
    spot: LonLat, match: sources.AddressMatch, nearby: sources.OsmNearby | None
) -> list[sources.OsmRoad]:
    if nearby is None:
        return []
    ((east_m, north_m),) = to_east_north([(match.lon, match.lat)], spot)
    reach_m = ROADS_ASKED_WITHIN_M - math.hypot(east_m, north_m)
    if reach_m < NEARBY_ROAD_RADIUS_M:
        return []
    return [
        road
        for road in nearby.roads
        if math.hypot(
            *nearest_point_on_line((0.0, 0.0), to_east_north(road.line, spot))
        )
        <= NEARBY_ROAD_RADIUS_M
    ]


def _osm_building(
    match: sources.AddressMatch,
    census: sources.CensusMatch | None,
    replies: Replies,
    addressed: sources.Structure | None,
) -> sources.OsmBuilding | MissingBuilding | sources.NoAnswer:
    nominatim = replies.nominatim
    if nominatim is not None and nominatim.building is not None:
        if _distance_m(nominatim.building, match) <= NOMINATIM_AGREEMENT_M:
            return nominatim.building
        logger.warning(
            "Nominatim building %s is too far from %s, ignoring it.",
            nominatim.building.url,
            match.address,
        )
    if isinstance(replies.nearby, sources.NoAnswer):
        return replies.nearby
    if not replies.nearby.buildings:
        return MissingBuilding(
            f"OpenStreetMap has no building within {_reach_m(match)} m"
        )
    aim = _aimed_at(match, addressed)
    nearest = nearest_building(replies.nearby.buildings, aim, census)
    if (
        addressed is not None
        and not _has_address(nearest, census)
        and _distance_m(nearest, aim) > SAME_BUILDING_M
    ):
        return MissingBuilding(
            "OpenStreetMap has no building where USA Structures puts this address"
        )
    return nearest


def _is_nearest_guess(
    osm: sources.OsmBuilding | MissingBuilding,
    structure: sources.Structure | None,
    census: sources.CensusMatch | None,
    nominatim: sources.NominatimMatch | None,
) -> bool:
    if isinstance(osm, MissingBuilding):
        return structure is not None
    matched_by_nominatim = nominatim is not None and osm is nominatim.building
    return not matched_by_nominatim and not _has_address(osm, census)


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


def _structure(
    client: httpx.Client,
    match: sources.AddressMatch,
    census: sources.CensusMatch | None,
    osm: sources.OsmBuilding | MissingBuilding,
    addressed: sources.Structure | None,
) -> sources.Structure | None | sources.NoAnswer:
    if isinstance(osm, MissingBuilding):
        if addressed is not None:
            return addressed
        reach_m = _reach_m(match)
        near = sources.usa_structures(client, match.lon, match.lat, reach_m)
        if isinstance(near, sources.NoAnswer):
            return near
        return nearest_structure(
            [s for s in near if not _has_another_number(s, census)],
            (match.lon, match.lat),
            reach_m,
        )
    middle = _middle(osm.ring)
    if addressed is not None and nearest_structure(
        [addressed], middle, SAME_BUILDING_M
    ):
        return addressed
    near = sources.usa_structures(client, *middle, NEARBY_BUILDING_RADIUS_M)
    if isinstance(near, sources.NoAnswer):
        return near
    return nearest_structure(near, middle, SAME_BUILDING_M)


def _chosen_ring(
    osm: sources.OsmBuilding | MissingBuilding, structure: sources.Structure | None
) -> list[LonLat] | None:
    if isinstance(osm, sources.OsmBuilding):
        return osm.ring
    return structure.ring if structure is not None else None


def inventory_inside(
    points: list[sources.InventoryPoint], ring: list[LonLat] | None
) -> sources.InventoryPoint | None:
    if not ring:
        return None
    middle = _middle(ring)
    outline = to_east_north(ring, middle)
    inside = [
        (math.hypot(*spot), point)
        for point in points
        for spot in to_east_north([point.location], middle)
        if distance_to_ring(spot, outline) == 0
    ]
    return min(inside, key=lambda reach: reach[0], default=(math.inf, None))[1]


def _why_no_structure(
    reply: sources.Structure | None | sources.NoAnswer, reach_m: int
) -> str:
    if isinstance(reply, sources.NoAnswer):
        return "USA Structures did not answer"
    return f"USA Structures has no building for this address within {reach_m} m"


def _aimed_at(
    match: sources.AddressMatch, addressed: sources.Structure | None
) -> sources.AddressMatch:
    if addressed is None:
        return match
    lon, lat = _middle(addressed.ring)
    return dataclasses.replace(match, lon=lon, lat=lat)


def _middle(ring: list[LonLat]) -> LonLat:
    return (
        sum(lon for lon, _ in ring) / len(ring),
        sum(lat for _, lat in ring) / len(ring),
    )


def _area_m2(structure: sources.Structure) -> float:
    return abs(signed_area(to_east_north(structure.ring, structure.ring[0])))


def _names_address(
    structure: sources.Structure, census: sources.CensusMatch | None
) -> bool:
    if census is None or structure.address is None:
        return False
    number, _, street = structure.address.partition(" ")
    return number == census.house_number and _is_named(street, census)


def _has_another_number(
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
            not _has_address(building, census),
            _distance_m(building, match),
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


def _has_address(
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


def _distance_m(building: sources.OsmBuilding, match: sources.AddressMatch) -> float:
    origin = (match.lon, match.lat)
    return distance_to_ring((0.0, 0.0), to_east_north(building.ring, origin))
