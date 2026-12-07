import logging
import os
import re
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import httpx
from pydantic import BaseModel, Field, TypeAdapter, ValidationError

from app.buildings.geometry import LonLat
from app.shared.media import JPEG
from app.shared.recorded_http import RecordingTransport, ReplayTransport

logger = logging.getLogger(__name__)

USER_AGENT = "Chalkline/0.1.0 (+https://github.com/HackedRico/chalkline)"
DEFAULT_TIMEOUT_S = 15.0
REPLAY_DIR_VARIABLE = "BUILDINGS_REPLAY_DIR"
RECORD_DIR_VARIABLE = "BUILDINGS_RECORD_DIR"
BUSY_STATUSES = frozenset({408, 429})

CENSUS_URL = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress"
CENSUS_TIMEOUT_S = 15.0

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_TIMEOUT_S = 10.0
NOMINATIM_INTERVAL_S = 1.0
NOMINATIM_MAX_WAIT_S = 2.0
NOMINATIM_HOUSE_NUMBER_RANK = 28
NOMINATIM_STREET_RANK = 26

OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
OVERPASS_TIMEOUT_S = 12.0
MIN_CLOSED_WAY_NODES = 4
MIN_LINE_NODES = 2

NAIP_URL = (
    "https://imagery.nationalmap.gov/arcgis/rest/services"
    "/USGSNAIPImagery/ImageServer/exportImage"
)
NAIP_TIMEOUT_S = 15.0

USA_STRUCTURES_URL = (
    "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services"
    "/USA_Structures_View/FeatureServer/0/query"
)
USA_STRUCTURES_TIMEOUT_S = 15.0
USA_STRUCTURES_FIELDS = "PROP_ADDR,OCC_CLS,PRIM_OCC,HEIGHT"
HOUSE_NUMBER = re.compile(r"[0-9A-Za-z-]+")
FIVE_DIGIT_ZIP = re.compile(r"[0-9]{5}")
RESIDENTIAL = "Residential"
UNCLASSIFIED = "Unclassified"
MANUFACTURED_HOME = "Manufactured Home"
HOUSE_OCCUPANCIES = frozenset({"Single Family Dwelling", MANUFACTURED_HOME})
HALL_OCCUPANCY_CLASSES = frozenset(
    {"Assembly", "Industrial", "Agriculture", "Utility and Misc"}
)
HALL_OCCUPANCIES = frozenset({"Wholesale Trade"})

CENSUS_ROADS_URL = (
    "https://tigerweb.geo.census.gov/arcgis/rest/services"
    "/TIGERweb/Transportation/MapServer"
)
CENSUS_ROADS_TIMEOUT_S = 10.0
LOCAL_ROADS_LAYER = 8
SECONDARY_ROADS_LAYER = 6
PRIMARY_ROADS_LAYER = 2
CENSUS_ROAD_LAYERS = (LOCAL_ROADS_LAYER, SECONDARY_ROADS_LAYER, PRIMARY_ROADS_LAYER)
PRIMARY_ROAD = "S1100"
SECONDARY_ROAD = "S1200"
LOCAL_STREET = "S1400"
CENSUS_STREET_CLASSES = frozenset({PRIMARY_ROAD, SECONDARY_ROAD, LOCAL_STREET})

MARYLAND_URL = "https://opendata.maryland.gov/resource/ed4q-f8tm.json"
MARYLAND_TIMEOUT_S = 15.0
MD_NUMBER = "premise_address_number_mdp_field_premsnum_sdat_field_20"
MD_STREET = "premise_address_name_mdp_field_premsnam_sdat_field_23"
MD_ZIP = "premise_address_zip_code_mdp_field_premzip_sdat_field_26"
MD_YEAR_BUILT = "c_a_m_a_system_data_year_built_yyyy_mdp_field_yearblt_sdat_field_235"
MD_AREA = "c_a_m_a_system_data_structure_area_sq_ft_mdp_field_sqftstrc_sdat_field_241"
MD_STYLE = (
    "additional_c_a_m_a_data_building_style_code_and_description"
    "_mdp_field_strustyl_descstyl_sdat_field_264"
)
MD_STORIES = re.compile(r"^STRY\b.*?(\d+)( 1/2)? Story")
MD_DWELLING_PREFIX = "STRY"
OSM_LICENSE = "ODbL 1.0"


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
OPENSTREETMAP = Source("OpenStreetMap", None, OSM_LICENSE)
CENSUS_ROADS = Source("US Census TIGERweb roads", None, "Public domain")


@dataclass(frozen=True)
class NoAnswer:
    source: str


@dataclass(frozen=True)
class AddressMatch:
    address: str
    lon: float
    lat: float


@dataclass(frozen=True)
class CensusMatch(AddressMatch):
    house_number: str
    street_name: str
    zip_code: str
    state: str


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
class CensusRoad:
    url: str
    line: list[LonLat]
    name: str
    is_street: bool


@dataclass(frozen=True)
class OsmNearby:
    buildings: list[OsmBuilding]
    roads: list[OsmRoad]


@dataclass(frozen=True)
class Structure:
    ring: list[LonLat]
    address: str | None
    occupancy_class: str | None
    occupancy: str | None
    height_m: float | None


@dataclass(frozen=True)
class NominatimMatch(AddressMatch):
    building: OsmBuilding | None
    pinpoints: Literal["address", "street", "area"]


@dataclass(frozen=True)
class Assessment:
    year_built: int | None
    living_area_sqft: int | None
    levels: int | None
    is_dwelling: bool


class Throttle:
    def __init__(self, interval_s: float, max_wait_s: float) -> None:
        self._interval_s = interval_s
        self._max_wait_s = max_wait_s
        self._lock = threading.Lock()
        self._next_slot = float("-inf")

    def wait(self) -> bool:
        with self._lock:
            now = time.monotonic()
            slot = max(now, self._next_slot)
            if slot - now > self._max_wait_s:
                return False
            self._next_slot = slot + self._interval_s
        time.sleep(slot - now)
        return True


nominatim_throttle = Throttle(NOMINATIM_INTERVAL_S, NOMINATIM_MAX_WAIT_S)


def transport_from_environment() -> httpx.BaseTransport | None:
    if record_directory := os.environ.get(RECORD_DIR_VARIABLE):
        return RecordingTransport(Path(record_directory))
    replay_directory = os.environ.get(REPLAY_DIR_VARIABLE)
    return ReplayTransport(Path(replay_directory)) if replay_directory else None


def open_client(transport: httpx.BaseTransport | None = None) -> httpx.Client:
    return httpx.Client(
        transport=transport or transport_from_environment(),
        headers={"User-Agent": USER_AGENT},
        timeout=DEFAULT_TIMEOUT_S,
        follow_redirects=True,
    )


class _CensusCoordinates(BaseModel):
    x: float
    y: float


class _CensusComponents(BaseModel):
    street_name: str = Field(alias="streetName")
    zip: str
    state: str


class _CensusAddressMatch(BaseModel):
    matched_address: str = Field(alias="matchedAddress")
    coordinates: _CensusCoordinates
    components: _CensusComponents = Field(alias="addressComponents")


class _CensusResult(BaseModel):
    address_matches: list[_CensusAddressMatch] = Field(alias="addressMatches")


class _CensusResponse(BaseModel):
    result: _CensusResult


class _Polygon(BaseModel):
    type: Literal["Polygon"]
    coordinates: list[list[tuple[float, float]]]


class _MultiPolygon(BaseModel):
    type: Literal["MultiPolygon"]
    coordinates: list[list[list[tuple[float, float]]]]


class _LineString(BaseModel):
    type: Literal["LineString"]
    coordinates: list[tuple[float, float]]


class _MultiLineString(BaseModel):
    type: Literal["MultiLineString"]
    coordinates: list[list[tuple[float, float]]]


class _OtherGeometry(BaseModel):
    type: str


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
    geojson: _Polygon | _MultiPolygon | _OtherGeometry | None = None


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


class _StructureProperties(BaseModel):
    address: str | None = Field(default=None, alias="PROP_ADDR")
    occupancy_class: str | None = Field(default=None, alias="OCC_CLS")
    occupancy: str | None = Field(default=None, alias="PRIM_OCC")
    height: float | None = Field(default=None, alias="HEIGHT")


class _StructureFeature(BaseModel):
    geometry: _Polygon | _MultiPolygon | _OtherGeometry | None = None
    properties: _StructureProperties


class _StructuresResponse(BaseModel):
    features: list[_StructureFeature]


class _CensusRoadProperties(BaseModel):
    name: str | None = Field(default=None, alias="NAME")
    feature_class: str | None = Field(default=None, alias="MTFCC")


class _CensusRoadFeature(BaseModel):
    geometry: _LineString | _MultiLineString | _OtherGeometry | None = None
    properties: _CensusRoadProperties


class _CensusRoadsResponse(BaseModel):
    features: list[_CensusRoadFeature]


class _MarylandRecord(BaseModel):
    year_built: str = Field(default="0", alias=MD_YEAR_BUILT)
    area: str = Field(default="0", alias=MD_AREA)
    style: str = Field(default="", alias=MD_STYLE)


_CENSUS = TypeAdapter(_CensusResponse)
_NOMINATIM = TypeAdapter(list[_NominatimHit])
_OVERPASS = TypeAdapter(_OverpassResponse)
_MARYLAND = TypeAdapter(list[_MarylandRecord])
_STRUCTURES = TypeAdapter(_StructuresResponse)
_CENSUS_ROADS = TypeAdapter(_CensusRoadsResponse)


def census_match(client: httpx.Client, address: str) -> CensusMatch | None | NoAnswer:
    params = {
        "address": address,
        "benchmark": "Public_AR_Current",
        "format": "json",
    }
    request = client.build_request(
        "GET", CENSUS_URL, params=params, timeout=CENSUS_TIMEOUT_S
    )
    response = _parse(_CENSUS, _fetch(client, request, CENSUS), CENSUS)
    if isinstance(response, NoAnswer):
        return response
    if response is None or not response.result.address_matches:
        return None
    match = response.result.address_matches[0]
    return CensusMatch(
        address=match.matched_address,
        lon=match.coordinates.x,
        lat=match.coordinates.y,
        house_number=match.matched_address.split(" ", 1)[0],
        street_name=match.components.street_name,
        zip_code=match.components.zip,
        state=match.components.state,
    )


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
    hits = _parse(_NOMINATIM, _fetch(client, request, NOMINATIM), NOMINATIM)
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


def naip_aerial(
    client: httpx.Client, south_west: LonLat, north_east: LonLat, size_px: int
) -> bytes | NoAnswer:
    corners = (*south_west, *north_east)
    params = {
        "bbox": ",".join(f"{degrees:.7f}" for degrees in corners),
        "bboxSR": "4326",
        "imageSR": "4326",
        "size": f"{size_px},{size_px}",
        "format": "jpg",
        "interpolation": "RSP_CubicConvolution",
        "f": "image",
    }
    request = client.build_request(
        "GET", NAIP_URL, params=params, timeout=NAIP_TIMEOUT_S
    )
    response = _send(client, request, NAIP)
    if isinstance(response, NoAnswer):
        return response
    content_type = response.headers.get("content-type", "")
    if response.is_error or not content_type.startswith(JPEG):
        logger.warning(
            "USGS NAIP sent %s %s, not a photo, skipping it.",
            response.status_code,
            content_type,
        )
        return NoAnswer(NAIP.name)
    return response.content


def usa_structures(
    client: httpx.Client,
    lon: float,
    lat: float,
    radius_m: int,
    house_number: str | None = None,
) -> list[Structure] | NoAnswer:
    params = _arcgis_features_around(lon, lat, radius_m, USA_STRUCTURES_FIELDS)
    if house_number is not None:
        if not HOUSE_NUMBER.fullmatch(house_number):
            return []
        params["where"] = f"PROP_ADDR LIKE '{house_number} %'"
    request = client.build_request(
        "GET", USA_STRUCTURES_URL, params=params, timeout=USA_STRUCTURES_TIMEOUT_S
    )
    response = _parse(
        _STRUCTURES, _fetch(client, request, USA_STRUCTURES), USA_STRUCTURES
    )
    if isinstance(response, NoAnswer):
        return response
    if response is None:
        return []
    return [
        Structure(
            ring=ring,
            address=feature.properties.address,
            occupancy_class=feature.properties.occupancy_class,
            occupancy=feature.properties.occupancy,
            height_m=feature.properties.height,
        )
        for feature in response.features
        if (ring := _outer_ring(feature.geometry)) is not None
        and len(ring) >= MIN_CLOSED_WAY_NODES
    ]


def census_roads(
    client: httpx.Client, lon: float, lat: float, radius_m: int
) -> list[CensusRoad] | NoAnswer:
    roads: list[CensusRoad] = []
    for layer in CENSUS_ROAD_LAYERS:
        layer_url = f"{CENSUS_ROADS_URL}/{layer}"
        request = client.build_request(
            "GET",
            f"{layer_url}/query",
            params=_arcgis_features_around(lon, lat, radius_m, "NAME,MTFCC"),
            timeout=CENSUS_ROADS_TIMEOUT_S,
        )
        response = _parse(
            _CENSUS_ROADS, _fetch(client, request, CENSUS_ROADS), CENSUS_ROADS
        )
        if isinstance(response, NoAnswer):
            return response
        roads += [
            CensusRoad(
                url=layer_url,
                line=line,
                name=feature.properties.name or "",
                is_street=feature.properties.feature_class in CENSUS_STREET_CLASSES,
            )
            for feature in (response.features if response else [])
            for line in _lines(feature.geometry)
            if len(line) >= MIN_LINE_NODES
        ]
    return roads


def maryland_assessment(
    client: httpx.Client, match: CensusMatch
) -> Assessment | None | NoAnswer:
    if (
        match.state != "MD"
        or not match.house_number.isdigit()
        or not FIVE_DIGIT_ZIP.fullmatch(match.zip_code)
    ):
        return None
    street = match.street_name.replace("'", "''")
    params = {
        "$select": f"{MD_YEAR_BUILT},{MD_AREA},{MD_STYLE}",
        "$where": (
            f"{MD_NUMBER}='{int(match.house_number):05d}' "
            f"AND {MD_STREET}='{street}' AND {MD_ZIP}='{match.zip_code}'"
        ),
        "$limit": "2",
    }
    request = client.build_request(
        "GET", MARYLAND_URL, params=params, timeout=MARYLAND_TIMEOUT_S
    )
    records = _parse(_MARYLAND, _fetch(client, request, MARYLAND), MARYLAND)
    if isinstance(records, NoAnswer):
        return records
    if not records:
        return None
    if len(records) > 1:
        logger.warning(
            "Maryland real property has several records for %s, skipping it.",
            match.address,
        )
        return None
    record = records[0]
    stories = MD_STORIES.match(record.style)
    return Assessment(
        year_built=_positive_int(record.year_built),
        living_area_sqft=_positive_int(record.area),
        levels=int(stories[1]) + (1 if stories[2] else 0) if stories else None,
        is_dwelling=record.style.startswith(MD_DWELLING_PREFIX),
    )


def _overpass_ways(
    client: httpx.Client, query: str
) -> list[_OverpassElement] | NoAnswer:
    for url in OVERPASS_URLS:
        request = client.build_request(
            "POST", url, data={"data": query}, timeout=OVERPASS_TIMEOUT_S
        )
        response = _parse(
            _OVERPASS, _fetch(client, request, OPENSTREETMAP), OPENSTREETMAP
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
    outer = _outer_ring(hit.geojson)
    if outer is None:
        return None
    return OsmBuilding(
        url=f"https://www.openstreetmap.org/{hit.osm_type}/{hit.osm_id}",
        ring=outer,
        tags=tags,
    )


def _outer_ring(
    geometry: _Polygon | _MultiPolygon | _OtherGeometry | None,
) -> list[LonLat] | None:
    match geometry:
        case _Polygon(coordinates=rings) if rings:
            return rings[0]
        case _MultiPolygon(coordinates=polygons) if polygons:
            return max((polygon[0] for polygon in polygons), key=len)
        case _:
            return None


def _lines(
    geometry: _LineString | _MultiLineString | _OtherGeometry | None,
) -> list[list[LonLat]]:
    match geometry:
        case _LineString(coordinates=line):
            return [line]
        case _MultiLineString(coordinates=lines):
            return lines
        case _:
            return []


def _arcgis_features_around(
    lon: float, lat: float, radius_m: int, fields: str
) -> dict[str, str]:
    return {
        "geometry": f"{lon:.6f},{lat:.6f}",
        "geometryType": "esriGeometryPoint",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "distance": str(radius_m),
        "units": "esriSRUnit_Meter",
        "outFields": fields,
        "outSR": "4326",
        "geometryPrecision": "7",
        "f": "geojson",
    }


def _positive_int(text: str) -> int | None:
    value = int(text) if text.isdigit() else 0
    return value if value > 0 else None


def _send(
    client: httpx.Client, request: httpx.Request, source: Source
) -> httpx.Response | NoAnswer:
    host = request.url.host
    try:
        response = client.send(request)
    except httpx.HTTPError as error:
        logger.warning("%s did not answer, skipping it: %r", host, error)
        return NoAnswer(source.name)
    if response.is_server_error or response.status_code in BUSY_STATUSES:
        logger.warning("%s answered %s, skipping it.", host, response.status_code)
        return NoAnswer(source.name)
    return response


def _fetch(
    client: httpx.Client, request: httpx.Request, source: Source
) -> object | None | NoAnswer:
    response = _send(client, request, source)
    if isinstance(response, NoAnswer):
        return response
    if response.is_client_error:
        logger.warning(
            "%s refused the request with %s, skipping it.",
            request.url.host,
            response.status_code,
        )
        return None
    try:
        return response.json()
    except ValueError as error:
        logger.warning("%s failed, skipping it: %r", request.url.host, error)
        return NoAnswer(source.name)


def _parse[T](
    adapter: TypeAdapter[T], body: object | None | NoAnswer, source: Source
) -> T | None | NoAnswer:
    if body is None or isinstance(body, NoAnswer):
        return body
    try:
        return adapter.validate_python(body)
    except ValidationError as error:
        logger.warning(
            "%s sent an unexpected shape, skipping it: %s", source.name, error
        )
        return NoAnswer(source.name)
