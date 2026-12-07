from collections.abc import Iterator
from pathlib import Path

import pytest
from app import buildings
from app.main import app
from app.shared.db import Base, get_session
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from chalkline_mcp.api import (
    ChalklineApi,
    EditKeyRejected,
    ProjectNotFound,
    RequestRejected,
)
from chalkline_mcp.tools import ChalklineTools, StartedProject

RECORDED_LOOKUPS = Path(buildings.__file__).parent / "fixtures"
RECORDED_ADDRESS = "7403 Dartmouth Ave, College Park, MD"
WEB_URL = "http://web.test"


@pytest.fixture
def tools(monkeypatch: pytest.MonkeyPatch) -> Iterator[ChalklineTools]:
    monkeypatch.setenv("BUILDINGS_REPLAY_DIR", str(RECORDED_LOOKUPS))
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    with Session(engine, expire_on_commit=False) as session:
        app.dependency_overrides[get_session] = lambda: session
        yield ChalklineTools(ChalklineApi(TestClient(app)), WEB_URL)
    app.dependency_overrides.clear()


@pytest.fixture
def started(tools: ChalklineTools) -> StartedProject:
    return tools.start_project(RECORDED_ADDRESS, "Trim repair", "Harlan & Sons")


def test_a_job_set_up_through_the_tools_reads_back_from_the_api(
    tools: ChalklineTools, started: StartedProject
) -> None:
    tools.add_scope_line(
        started.project_id,
        started.edit_key,
        "Replace the front left corner board",
        "included",
        450,
        "Rot along the bottom edge",
        "front_left_corner",
    )
    added = tools.add_scope_line(
        started.project_id, started.edit_key, "Garage door trim", "excluded"
    )

    scope = tools.list_scope(started.project_id)
    assert "DARTMOUTH" in started.matched_address.upper()
    assert added.line.position == 2
    assert [(line.title, line.price, line.place) for line in scope.included] == [
        ("Replace the front left corner board", "$450.00", "front_left_corner")
    ]
    assert [line.title for line in scope.excluded] == ["Garage door trim"]
    assert scope.included_total == "$450.00"
    assert not scope.customer_agreed


def test_the_links_carry_the_key_the_api_accepts(
    tools: ChalklineTools, started: StartedProject
) -> None:
    links = tools.get_links(started.project_id, started.edit_key)

    assert links.customer_link == f"{WEB_URL}/p/{started.project_id}"
    assert links.contractor_link == f"{links.customer_link}#key={started.edit_key}"


def test_a_wrong_edit_key_is_refused_by_the_api(
    tools: ChalklineTools, started: StartedProject
) -> None:
    with pytest.raises(EditKeyRejected):
        tools.add_scope_line(started.project_id, "k_guess", "Paint", "included")
    with pytest.raises(EditKeyRejected):
        tools.get_links(started.project_id, "k_guess")


def test_an_unknown_project_is_reported_as_not_found(tools: ChalklineTools) -> None:
    with pytest.raises(ProjectNotFound, match="call `start_project`"):
        tools.list_scope("p_missing")


def test_a_rejected_request_passes_on_the_api_sentence(
    tools: ChalklineTools,
) -> None:
    with pytest.raises(RequestRejected, match=r"rejected the request: `title`: \S"):
        tools.start_project(RECORDED_ADDRESS, "   ")
