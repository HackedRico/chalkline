import logging

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.buildings import sources
from app.buildings.geometry import distance_to_ring, to_east_north
from app.buildings.models import Building
from app.buildings.schemas import Address, BuildingRead
from app.buildings.survey import CENSUS, NOMINATIM, MissingBuilding, describe

__all__ = [
    "Address",
    "AddressNotFound",
    "Building",
    "BuildingRead",
    "find_or_create",
    "get",
]

logger = logging.getLogger(__name__)

NEARBY_BUILDING_RADIUS_M = 60
NOMINATIM_AGREEMENT_M = 150.0


class AddressNotFound(LookupError):
    pass


def find_or_create(session: Session, address: str) -> Building:
    with sources.open_client() as client:
        census = sources.census_match(client, address)
        if census is not None and (known := _find(session, census.address)):
            return known
        nominatim = sources.nominatim_search(client, address)
        match = census or nominatim
        if match is None:
            raise AddressNotFound(
                "No source matched this address. Check the street number and city."
            )
        if known := _find(session, match.address):
            return known
        building = _survey(client, match, census, nominatim)
    session.add(building)
    session.commit()
    return building


def get(session: Session, building_id: str) -> Building | None:
    return session.get(Building, building_id)


def _find(session: Session, matched_address: str) -> Building | None:
    return session.scalar(select(Building).where(Building.address == matched_address))


def _survey(
    client: httpx.Client,
    match: sources.AddressMatch,
    census: sources.CensusMatch | None,
    nominatim: sources.NominatimMatch | None,
) -> Building:
    osm = _osm_building(client, match, census, nominatim)
    assessment = sources.maryland_assessment(client, census) if census else None
    return describe(match, osm, assessment, geocoder=CENSUS if census else NOMINATIM)


def _osm_building(
    client: httpx.Client,
    match: sources.AddressMatch,
    census: sources.CensusMatch | None,
    nominatim: sources.NominatimMatch | None,
) -> sources.OsmBuilding | MissingBuilding:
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
    if nearby is None:
        return MissingBuilding("Overpass could not be reached")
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


def _has_address(
    building: sources.OsmBuilding, census: sources.CensusMatch | None
) -> bool:
    if census is None:
        return False
    street_words = building.tags.get("addr:street", "").upper().split()
    return (
        building.tags.get("addr:housenumber") == census.house_number
        and census.street_name in street_words
    )


def _distance_m(building: sources.OsmBuilding, match: sources.AddressMatch) -> float:
    origin = (match.lon, match.lat)
    return distance_to_ring((0.0, 0.0), to_east_north(building.ring, origin))
