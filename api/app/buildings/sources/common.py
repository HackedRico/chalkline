import logging
import os
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import httpx
from pydantic import BaseModel, TypeAdapter, ValidationError

from app.buildings.geometry import LonLat
from app.shared.recorded_http import RecordingTransport, ReplayTransport

logger = logging.getLogger(__name__)


USER_AGENT = "Chalkline/0.1.0 (+https://github.com/HackedRico/chalkline)"
DEFAULT_TIMEOUT_S = 15.0
REPLAY_DIR_VARIABLE = "BUILDINGS_REPLAY_DIR"
RECORD_DIR_VARIABLE = "BUILDINGS_RECORD_DIR"
BUSY_STATUSES = frozenset({408, 429})
MIN_CLOSED_WAY_NODES = 4
OSM_LICENSE = "ODbL 1.0"


@dataclass(frozen=True)
class Source:
    name: str
    url: str | None
    license: str | None


@dataclass(frozen=True)
class NoAnswer:
    source: str


@dataclass(frozen=True)
class AddressMatch:
    address: str
    lon: float
    lat: float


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


class Polygon(BaseModel):
    type: Literal["Polygon"]
    coordinates: list[list[tuple[float, float]]]


class MultiPolygon(BaseModel):
    type: Literal["MultiPolygon"]
    coordinates: list[list[list[tuple[float, float]]]]


class LineString(BaseModel):
    type: Literal["LineString"]
    coordinates: list[tuple[float, float]]


class MultiLineString(BaseModel):
    type: Literal["MultiLineString"]
    coordinates: list[list[tuple[float, float]]]


class OtherGeometry(BaseModel):
    type: str


def outer_ring(
    geometry: Polygon | MultiPolygon | OtherGeometry | None,
) -> list[LonLat] | None:
    match geometry:
        case Polygon(coordinates=rings) if rings:
            return rings[0]
        case MultiPolygon(coordinates=polygons) if polygons:
            return max((polygon[0] for polygon in polygons), key=len)
        case _:
            return None


def lines_of(
    geometry: LineString | MultiLineString | OtherGeometry | None,
) -> list[list[LonLat]]:
    match geometry:
        case LineString(coordinates=line):
            return [line]
        case MultiLineString(coordinates=lines):
            return lines
        case _:
            return []


def arcgis_features_around(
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


def positive_int(text: str) -> int | None:
    value = int(text) if text.isdigit() else 0
    return value if value > 0 else None


def send(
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


def fetch(
    client: httpx.Client, request: httpx.Request, source: Source
) -> object | None | NoAnswer:
    response = send(client, request, source)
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


def parse[T](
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
