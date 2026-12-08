import functools
from collections.abc import Callable, Iterator
from io import BytesIO
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.buildings import sources
from app.buildings.geometry import LonLat, to_lon_lat
from app.main import app
from app.shared.db import Base, get_session
from app.shared.media import JPEG
from app.shared.recorded_http import ReplayTransport

RECORDED = Path(__file__).parent / "app" / "buildings" / "fixtures"
CENSUS_HOST = httpx.URL(sources.CENSUS_URL).host
NOMINATIM_HOST = httpx.URL(sources.NOMINATIM_URL).host
OVERPASS_HOST, OVERPASS_MIRROR_HOST = (
    httpx.URL(url).host for url in sources.OVERPASS_URLS
)
NAIP_HOST = httpx.URL(sources.NAIP_URL).host
USA_STRUCTURES_HOST = httpx.URL(sources.USA_STRUCTURES_URL).host
CENSUS_ROADS_HOST = httpx.URL(sources.CENSUS_ROADS_URL).host
MARYLAND_HOST = httpx.URL(sources.MARYLAND_URL).host
FAKE_JPEG = b"\xff\xd8\xff\xe0 aerial"
ORIGIN = (-76.93, 38.98)

type Handler = Callable[[httpx.Request], httpx.Response]


def answer(status: int, body: object = None) -> Handler:
    return lambda request: httpx.Response(status, json=body, request=request)


def unreachable(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectTimeout("timed out", request=request)


def answer_with_a_photo(request: httpx.Request) -> httpx.Response:
    return httpx.Response(
        200, content=FAKE_JPEG, headers={"content-type": JPEG}, request=request
    )


def structure(
    address: str | None,
    east_m: float,
    north_m: float,
    side_m: float = 10,
    occupancy_class: str = "Residential",
    origin: LonLat = ORIGIN,
) -> sources.Structure:
    corners = [
        (east_m, north_m),
        (east_m + side_m, north_m),
        (east_m + side_m, north_m + side_m),
        (east_m, north_m + side_m),
    ]
    return sources.Structure(
        ring=[to_lon_lat(corner, origin) for corner in corners],
        address=address,
        occupancy_class=occupancy_class,
        occupancy=None,
        height_m=None,
    )


def solid_jpeg(width: int, height: int, color: str) -> bytes:
    encoded = BytesIO()
    Image.new("RGB", (width, height), color).save(encoded, "JPEG")
    return encoded.getvalue()


def pixel_size(jpeg: bytes) -> tuple[int, int]:
    with Image.open(BytesIO(jpeg)) as image:
        assert image.format == "JPEG"
        return image.size


class FakeNetwork(httpx.BaseTransport):
    def __init__(self, replay: ReplayTransport) -> None:
        self._replay = replay
        self._overrides: dict[str, Handler] = {}
        self.requests: list[httpx.Request] = []

    def override(self, host: str, handler: Handler) -> None:
        self._overrides[host] = handler

    def hosts(self) -> list[str]:
        return [request.url.host for request in self.requests]

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        handler = self._overrides.get(request.url.host)
        if handler is not None:
            return handler(request)
        return self._replay.handle_request(request)


@pytest.fixture(autouse=True)
def network(monkeypatch: pytest.MonkeyPatch) -> FakeNetwork:
    fake = FakeNetwork(ReplayTransport(RECORDED))
    monkeypatch.setattr(
        sources, "open_client", functools.partial(sources.open_client, fake)
    )
    monkeypatch.setattr(sources.nominatim, "nominatim_throttle", sources.Throttle(0, 0))
    return fake


@pytest.fixture
def session() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    with Session(engine, expire_on_commit=False) as session:
        yield session


@pytest.fixture
def client(session: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_session] = lambda: session
    yield TestClient(app)
    app.dependency_overrides.clear()
