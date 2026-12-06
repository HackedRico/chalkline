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
from app.main import app
from app.shared.db import Base, get_session
from app.shared.recorded_http import ReplayTransport

RECORDED = Path(__file__).parent / "app" / "buildings" / "fixtures"

type Handler = Callable[[httpx.Request], httpx.Response]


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
    monkeypatch.setattr(sources, "nominatim_throttle", sources.Throttle(0))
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
