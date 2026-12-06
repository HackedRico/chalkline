import httpx
from sqlalchemy.orm import Session

from app.projects import service
from app.projects.schemas import Anchor, LineCreate
from app.shared.recorded_http import ReplayTransport
from conftest import RECORDED, FakeNetwork

HOUSE = "7505 Princeton Ave, College Park, MD"
MAIN_OVERPASS = "overpass-api.de"
FRONT_OF_THE_RECTANGLE = Anchor(position=(0.0, 1.5, 4.5), normal=(0.0, 0.0, 1.0))


def unreachable(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectTimeout("timed out", request=request)


def recorded(request: httpx.Request) -> httpx.Response:
    return ReplayTransport(RECORDED).handle_request(request)


def test_pins_stay_on_the_building_they_were_placed_on_after_a_retried_lookup(
    session: Session, network: FakeNetwork
) -> None:
    network.override(MAIN_OVERPASS, unreachable)
    pinned = service.create_project(session, HOUSE, "Siding", "", "", "k_pinned")
    rectangle = pinned.building.footprint
    service.add_line(
        session,
        pinned.id,
        LineCreate(title="Siding, front wall", anchor=FRONT_OF_THE_RECTANGLE),
    )
    network.override(MAIN_OVERPASS, recorded)

    retried = service.create_project(session, HOUSE, "Gutters", "", "", "k_retried")

    reread = service.get_project(session, pinned.id)
    assert reread.building.footprint == rectangle
    assert reread.lines[0].anchor == FRONT_OF_THE_RECTANGLE.model_dump(mode="json")
    assert len(rectangle) == 4
    assert len(retried.building.footprint) > 4
