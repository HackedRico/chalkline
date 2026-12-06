import logging
import math

import httpx
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.buildings import sources
from app.buildings.geometry import (
    LonLat,
    distance_to_ring,
    nearest_point_on_line,
    square_around,
    to_east_north,
    unit_xz,
)
from app.buildings.models import Building, BuildingAerial
from app.buildings.schemas import Address, BuildingRead
from app.buildings.survey import (
    CENSUS,
    MARYLAND,
    NOMINATIM,
    MissingBuilding,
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
    "SourcesUnavailable",
    "aerial_jpeg",
    "find_or_create",
    "get",
]

logger = logging.getLogger(__name__)

NEARBY_BUILDING_RADIUS_M = 60
NOMINATIM_AGREEMENT_M = 150.0
NEARBY_ROAD_RADIUS_M = 120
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


class AddressNotFound(LookupError):
    pass


class SourcesUnavailable(RuntimeError):
    pass


def find_or_create(session: Session, address: str) -> Building:
    with sources.open_client() as client:
        census_reply = sources.census_match(client, address)
        census = _answered(census_reply)
        if census is not None and (final := _find_final(session, census.address)):
            return final
        nominatim_reply = sources.nominatim_search(client, address)
        nominatim = _answered(nominatim_reply)
        match = census or nominatim
        if match is None:
            if isinstance(census_reply, sources.NoAnswer) or isinstance(
                nominatim_reply, sources.NoAnswer
            ):
                raise SourcesUnavailable(
                    "The address lookup services did not answer. Try again in a minute."
                )
            raise AddressNotFound(
                "No source matched this address. Check the street number and city."
            )
        known = _find(session, match.address)
        if known is not None and known.is_final:
            return known
        building = _survey(client, match, census, nominatim)
        if isinstance(census_reply, sources.NoAnswer):
            building.unanswered = [*building.unanswered, CENSUS.name]
    if known is not None:
        return _improved(session, known, building)
    return _saved(session, building)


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
    return session.scalar(select(Building).where(Building.address == matched_address))


def _find_final(session: Session, matched_address: str) -> Building | None:
    known = _find(session, matched_address)
    return known if known is not None and known.is_final else None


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


def _survey(
    client: httpx.Client,
    match: sources.AddressMatch,
    census: sources.CensusMatch | None,
    nominatim: sources.NominatimMatch | None,
) -> Building:
    osm_reply = _osm_building(client, match, census, nominatim)
    osm = (
        MissingBuilding("Overpass could not be reached")
        if isinstance(osm_reply, sources.NoAnswer)
        else osm_reply
    )
    assessment_reply = sources.maryland_assessment(client, census) if census else None
    building = describe(
        match,
        osm,
        _answered(assessment_reply),
        geocoder=CENSUS if census else NOMINATIM,
    )
    roads_reply = sources.overpass_roads(
        client, building.lon, building.lat, NEARBY_ROAD_RADIUS_M
    )
    roads = _answered(roads_reply) or []
    side = street_side(roads, (building.lon, building.lat), census)
    if side is not None:
        face_street(building, side)
    replies = {
        OVERPASS: (osm_reply, roads_reply),
        MARYLAND.name: (assessment_reply,),
    }
    building.unanswered = [
        source
        for source, asked in replies.items()
        if any(isinstance(reply, sources.NoAnswer) for reply in asked)
    ]
    return building


def _osm_building(
    client: httpx.Client,
    match: sources.AddressMatch,
    census: sources.CensusMatch | None,
    nominatim: sources.NominatimMatch | None,
) -> sources.OsmBuilding | MissingBuilding | sources.NoAnswer:
    if nominatim is not None and nominatim.building is not None:
        if _distance_m(nominatim.building, match) <= NOMINATIM_AGREEMENT_M:
            return nominatim.building
        logger.warning(
            "Nominatim building %s is too far from %s, ignoring it.",
            nominatim.building.url,
            match.address,
        )
    nearby = sources.overpass_buildings(
        client, match.lon, match.lat, NEARBY_BUILDING_RADIUS_M
    )
    if isinstance(nearby, sources.NoAnswer):
        return nearby
    if not nearby:
        return MissingBuilding(
            f"OpenStreetMap has no building within {NEARBY_BUILDING_RADIUS_M} m"
        )
    return nearest_building(nearby, match, census)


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
    roads: list[sources.OsmRoad],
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
            not _is_named(reach[0].tags.get("name", ""), census),
            reach[0].tags.get("highway") not in STREET_KINDS,
            math.hypot(*reach[1]),
        ),
    )
    direction = unit_xz(nearest)
    if direction is None:
        return None
    return StreetSide(direction=direction, road_url=road.url)


def _has_address(
    building: sources.OsmBuilding, census: sources.CensusMatch | None
) -> bool:
    return (
        census is not None
        and building.tags.get("addr:housenumber") == census.house_number
        and _is_named(building.tags.get("addr:street", ""), census)
    )


def _is_named(osm_street: str, census: sources.CensusMatch | None) -> bool:
    return census is not None and census.street_name in osm_street.upper().split()


def _distance_m(building: sources.OsmBuilding, match: sources.AddressMatch) -> float:
    origin = (match.lon, match.lat)
    return distance_to_ring((0.0, 0.0), to_east_north(building.ring, origin))
