import logging
from dataclasses import dataclass
from typing import Literal

import httpx
from pydantic import BaseModel, TypeAdapter

from app.buildings.sources.common import (
    OSM_LICENSE,
    AddressMatch,
    MultiPolygon,
    NoAnswer,
    OtherGeometry,
    Polygon,
    Source,
    Throttle,
    fetch,
    outer_ring,
    parse,
)
from app.buildings.sources.openstreetmap import OsmBuilding

logger = logging.getLogger(__name__)

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_TIMEOUT_S = 10.0
NOMINATIM_INTERVAL_S = 1.0
NOMINATIM_MAX_WAIT_S = 2.0
NOMINATIM_HOUSE_NUMBER_RANK = 28
NOMINATIM_STREET_RANK = 26
NOMINATIM = Source(
    "OpenStreetMap Nominatim", "https://nominatim.openstreetmap.org", OSM_LICENSE
)


@dataclass(frozen=True)
class NominatimMatch(AddressMatch):
    building: OsmBuilding | None
    pinpoints: Literal["address", "street", "area"]


nominatim_throttle = Throttle(NOMINATIM_INTERVAL_S, NOMINATIM_MAX_WAIT_S)


class _NominatimHit(BaseModel):
    lat: float
    lon: float
    display_name: str
    category: str
    type: str
    osm_type: str
    osm_id: int
    place_rank: int
    extratags: dict[str, str] | None = None
    geojson: Polygon | MultiPolygon | OtherGeometry | None = None


_NOMINATIM = TypeAdapter(list[_NominatimHit])


def nominatim_search(
    client: httpx.Client, address: str
) -> NominatimMatch | None | NoAnswer:
    params = {
        "q": address,
        "format": "jsonv2",
        "polygon_geojson": "1",
        "extratags": "1",
        "limit": "1",
    }
    if not nominatim_throttle.wait():
        logger.warning("Nominatim is busy with other lookups, skipping it.")
        return NoAnswer(NOMINATIM.name)
    request = client.build_request(
        "GET", NOMINATIM_URL, params=params, timeout=NOMINATIM_TIMEOUT_S
    )
    hits = parse(_NOMINATIM, fetch(client, request, NOMINATIM), NOMINATIM)
    if isinstance(hits, NoAnswer):
        return hits
    if not hits:
        return None
    hit = hits[0]
    return NominatimMatch(
        address=hit.display_name,
        lon=hit.lon,
        lat=hit.lat,
        building=_nominatim_building(hit),
        pinpoints=_pinpointed_by(hit.place_rank),
    )


def _pinpointed_by(place_rank: int) -> Literal["address", "street", "area"]:
    if place_rank >= NOMINATIM_HOUSE_NUMBER_RANK:
        return "address"
    return "street" if place_rank >= NOMINATIM_STREET_RANK else "area"


def _nominatim_building(hit: _NominatimHit) -> OsmBuilding | None:
    tags = dict(hit.extratags or {})
    if hit.category == "building":
        tags.setdefault("building", hit.type)
    if "building" not in tags:
        return None
    outer = outer_ring(hit.geojson)
    if outer is None:
        return None
    return OsmBuilding(
        url=f"https://www.openstreetmap.org/{hit.osm_type}/{hit.osm_id}",
        ring=outer,
        tags=tags,
    )
