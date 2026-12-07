import logging
from dataclasses import dataclass

import httpx
from pydantic import BaseModel, TypeAdapter

from app.buildings.geometry import LonLat
from app.buildings.sources.common import (
    MIN_CLOSED_WAY_NODES,
    OSM_LICENSE,
    NoAnswer,
    Source,
    fetch,
    parse,
)

logger = logging.getLogger(__name__)

OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
OVERPASS_TIMEOUT_S = 12.0
MIN_LINE_NODES = 2
OPENSTREETMAP = Source("OpenStreetMap", None, OSM_LICENSE)


@dataclass(frozen=True)
class OsmBuilding:
    url: str
    ring: list[LonLat]
    tags: dict[str, str]


@dataclass(frozen=True)
class OsmRoad:
    url: str
    line: list[LonLat]
    tags: dict[str, str]


@dataclass(frozen=True)
class OsmNearby:
    buildings: list[OsmBuilding]
    roads: list[OsmRoad]


class _OverpassPoint(BaseModel):
    lat: float
    lon: float


class _OverpassElement(BaseModel):
    type: str
    id: int
    geometry: list[_OverpassPoint] = []
    tags: dict[str, str] = {}


class _OverpassResponse(BaseModel):
    elements: list[_OverpassElement]
    remark: str | None = None


_OVERPASS = TypeAdapter(_OverpassResponse)


def overpass_nearby(
    client: httpx.Client,
    lon: float,
    lat: float,
    building_radius_m: int,
    road_radius_m: int,
) -> OsmNearby | NoAnswer:
    query = (
        "[out:json][timeout:10];"
        "("
        f'way(around:{building_radius_m},{lat},{lon})["building"];'
        f'way(around:{road_radius_m},{lat},{lon})["highway"][!"building"];'
        ");"
        "out tags geom;"
    )
    ways = _overpass_ways(client, query)
    if isinstance(ways, NoAnswer):
        return ways
    return OsmNearby(
        buildings=[
            OsmBuilding(url=_way_url(way), ring=_lon_lats(way), tags=way.tags)
            for way in ways
            if "building" in way.tags and len(way.geometry) >= MIN_CLOSED_WAY_NODES
        ],
        roads=_roads([way for way in ways if "building" not in way.tags]),
    )


def _overpass_ways(
    client: httpx.Client, query: str
) -> list[_OverpassElement] | NoAnswer:
    for url in OVERPASS_URLS:
        request = client.build_request(
            "POST", url, data={"data": query}, timeout=OVERPASS_TIMEOUT_S
        )
        response = parse(
            _OVERPASS, fetch(client, request, OPENSTREETMAP), OPENSTREETMAP
        )
        if response is None or isinstance(response, NoAnswer):
            continue
        if response.remark is not None and not response.elements:
            logger.warning("Overpass at %s failed: %s", url, response.remark)
            continue
        return [element for element in response.elements if element.type == "way"]
    return NoAnswer(OPENSTREETMAP.name)


def _roads(ways: list[_OverpassElement]) -> list[OsmRoad]:
    return [
        OsmRoad(url=_way_url(way), line=_lon_lats(way), tags=way.tags)
        for way in ways
        if len(way.geometry) >= MIN_LINE_NODES
    ]


def _way_url(way: _OverpassElement) -> str:
    return f"https://www.openstreetmap.org/way/{way.id}"


def _lon_lats(way: _OverpassElement) -> list[LonLat]:
    return [(point.lon, point.lat) for point in way.geometry]
