import anyio
import httpx
import pytest

from chalkline_mcp.api import (
    ApiTimedOut,
    ApiUnreachable,
    EditKeyRejected,
    ProjectNotFound,
    RequestRejected,
    UnexpectedResponse,
)
from chalkline_mcp.fake_api import (
    API_URL,
    UNMATCHED_ADDRESS,
    FakeChalklineApi,
    tools_over,
)
from chalkline_mcp.server import API_TIMEOUT_SECONDS, build_server
from chalkline_mcp.tools import ChalklineTools, InvalidPrice, StartedProject


@pytest.fixture
def fake_api() -> FakeChalklineApi:
    return FakeChalklineApi()


@pytest.fixture
def tools(fake_api: FakeChalklineApi) -> ChalklineTools:
    return tools_over(fake_api.handle)


@pytest.fixture
def started(tools: ChalklineTools) -> StartedProject:
    return tools.start_project("7400 Baltimore Ave, College Park", "Trim repair")


@pytest.fixture
def project_id(started: StartedProject) -> str:
    return started.project_id


@pytest.fixture
def edit_key(started: StartedProject) -> str:
    return started.edit_key


def test_start_project_returns_matched_address_and_both_links(
    tools: ChalklineTools,
) -> None:
    started = tools.start_project(
        "7400 Baltimore Ave, College Park", "Trim repair", "Harlan & Sons", "Sam Rivera"
    )

    assert started.matched_address == "7400 BALTIMORE AVE, COLLEGE PARK, MD, 20740"
    assert started.title == "Trim repair"
    assert started.customer_link == f"http://web.test/p/{started.project_id}"
    assert started.contractor_link == f"{started.customer_link}?key={started.edit_key}"


def test_start_project_passes_on_the_api_advice_for_an_unmatched_address(
    tools: ChalklineTools,
) -> None:
    with pytest.raises(RequestRejected, match="Check the street number and city"):
        tools.start_project(UNMATCHED_ADDRESS, "Trim repair")


def test_add_scope_line_sends_cents_and_reports_the_new_total(
    tools: ChalklineTools, fake_api: FakeChalklineApi, project_id: str, edit_key: str
) -> None:
    tools.add_scope_line(
        project_id,
        edit_key,
        "Replace the front left corner board",
        "included",
        450,
        "Rot",
    )
    added = tools.add_scope_line(
        project_id, edit_key, "Patch the rake board", "included", 19.99, "Split"
    )

    assert [line["price_cents"] for line in fake_api.projects[project_id]["lines"]] == [
        45000,
        1999,
    ]
    assert added.line.position == 2
    assert added.line.price == "$19.99"
    assert added.included_total == "$469.99"


def test_add_scope_line_keeps_excluded_and_done_lines_out_of_the_total(
    tools: ChalklineTools, project_id: str, edit_key: str
) -> None:
    tools.add_scope_line(
        project_id, edit_key, "Replace two corner boards", "included", 900
    )
    tools.add_scope_line(
        project_id,
        edit_key,
        "Garage door trim",
        "excluded",
        reason="Not part of this job",
    )
    added = tools.add_scope_line(project_id, edit_key, "Remove the old gutter", "done")

    assert added.line.status == "done"
    assert added.line.price is None
    assert added.included_total == "$900.00"


def test_add_scope_line_pins_the_line_to_the_place_the_contractor_named(
    tools: ChalklineTools, fake_api: FakeChalklineApi, project_id: str, edit_key: str
) -> None:
    added = tools.add_scope_line(
        project_id,
        edit_key,
        "Replace the front left corner board",
        "included",
        450,
        place="front_left_corner",
    )

    sent = fake_api.projects[project_id]["lines"][0]
    assert (sent["place"], sent["space"], sent["anchor"]) == (
        "front_left_corner",
        "exterior",
        None,
    )
    assert added.line.place == "front_left_corner"


def test_a_line_with_no_named_place_is_left_for_the_contractor_to_pin(
    tools: ChalklineTools, fake_api: FakeChalklineApi, project_id: str, edit_key: str
) -> None:
    tools.add_scope_line(
        project_id, edit_key, "Flash the chimney", "included", 600, place="roof"
    )
    added = tools.add_scope_line(project_id, edit_key, "Patch the rake board", "done")

    assert fake_api.projects[project_id]["lines"][1]["place"] is None
    assert added.line.place is None
    assert [line.place for line in tools.list_scope(project_id).included] == ["roof"]


@pytest.mark.parametrize("status", ["excluded", "done"])
def test_add_scope_line_refuses_a_price_on_a_line_outside_the_price(
    tools: ChalklineTools,
    fake_api: FakeChalklineApi,
    project_id: str,
    edit_key: str,
    status: str,
) -> None:
    with pytest.raises(InvalidPrice, match="Drop `price_dollars`"):
        tools.add_scope_line(project_id, edit_key, "Garage door trim", status, 300)

    assert fake_api.projects[project_id]["lines"] == []


def test_add_scope_line_refuses_a_negative_price(
    tools: ChalklineTools, project_id: str, edit_key: str
) -> None:
    with pytest.raises(InvalidPrice, match="zero or more"):
        tools.add_scope_line(project_id, edit_key, "Credit", "included", -50)


def test_list_scope_groups_lines_by_status_with_total_and_agreement(
    tools: ChalklineTools, fake_api: FakeChalklineApi, project_id: str, edit_key: str
) -> None:
    tools.add_scope_line(
        project_id, edit_key, "Replace two corner boards", "included", 900
    )
    tools.add_scope_line(project_id, edit_key, "Patch the rake board", "included", 300)
    tools.add_scope_line(project_id, edit_key, "Garage door trim", "excluded")
    fake_api.projects[project_id]["agreed_at"] = "2026-12-05T22:00:00Z"

    scope = tools.list_scope(project_id)

    assert [line.title for line in scope.included] == [
        "Replace two corner boards",
        "Patch the rake board",
    ]
    assert [line.title for line in scope.excluded] == ["Garage door trim"]
    assert scope.done == []
    assert scope.included_total == "$1,200.00"
    assert scope.customer_agreed


def test_get_links_returns_contractor_and_customer_links(
    tools: ChalklineTools, project_id: str, edit_key: str
) -> None:
    links = tools.get_links(project_id, edit_key)

    assert links.customer_link == f"http://web.test/p/{project_id}"
    assert links.contractor_link == f"http://web.test/p/{project_id}?key={edit_key}"


@pytest.mark.parametrize("call", ["get_links", "add_scope_line"])
def test_a_wrong_edit_key_points_at_the_key_from_start_project(
    tools: ChalklineTools, fake_api: FakeChalklineApi, project_id: str, call: str
) -> None:
    arguments = {"get_links": [], "add_scope_line": ["Paint", "included"]}[call]

    with pytest.raises(EditKeyRejected, match="`edit_key` that `start_project`"):
        getattr(tools, call)(project_id, "k_guess", *arguments)

    assert fake_api.projects[project_id]["lines"] == []


def test_an_unknown_project_points_at_start_project(tools: ChalklineTools) -> None:
    with pytest.raises(ProjectNotFound, match="call `start_project`"):
        tools.list_scope("p_missing")
    with pytest.raises(ProjectNotFound, match="call `start_project`"):
        tools.get_links("p_missing", "k_any")


def test_a_stopped_api_names_the_url_and_how_to_start_it() -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    with pytest.raises(ApiUnreachable, match="not running") as error:
        tools_over(refuse).start_project("7400 Baltimore Ave", "Trim repair")

    assert API_URL in str(error.value)
    assert "CHALKLINE_API_URL" in str(error.value)


def test_a_slow_address_lookup_is_reported_as_slow_with_advice_to_try_once_more() -> (
    None
):
    def stall(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("The read operation timed out", request=request)

    with pytest.raises(ApiTimedOut, match="call `start_project` once more") as error:
        tools_over(stall).start_project("7400 Baltimore Ave", "Trim repair")

    assert "may still have been created" in str(error.value)
    assert "not running" not in str(error.value)


def test_a_slow_answer_to_a_new_line_says_to_check_before_adding_it_again(
    fake_api: FakeChalklineApi, project_id: str, edit_key: str
) -> None:
    def stall_on_lines(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/lines"):
            raise httpx.ReadTimeout("The read operation timed out", request=request)
        return fake_api.handle(request)

    with pytest.raises(ApiTimedOut, match="Call `list_scope` to check") as error:
        tools_over(stall_on_lines).add_scope_line(
            project_id, edit_key, "Paint", "included"
        )

    assert "not running" not in str(error.value)


def test_the_plugin_waits_longer_than_the_slowest_address_lookup() -> None:
    census, nominatim_wait, nominatim, overpass_mirrors, maryland = (
        15,
        1,
        10,
        2 * 40,
        15,
    )

    assert API_TIMEOUT_SECONDS > (
        census + nominatim_wait + nominatim + overpass_mirrors + maryland
    )


def test_a_server_error_reports_the_status_and_detail() -> None:
    def fail(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="Internal Server Error")

    with pytest.raises(UnexpectedResponse, match="500: Internal Server Error"):
        tools_over(fail).list_scope("p_1")


def test_a_response_that_is_not_a_project_is_reported() -> None:
    def wrong_service(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"hello": "world"})

    with pytest.raises(UnexpectedResponse, match="CHALKLINE_API_URL"):
        tools_over(wrong_service).list_scope("p_1")


def test_the_server_offers_the_four_tools_with_typed_arguments(
    tools: ChalklineTools,
) -> None:
    listed = {tool.name: tool for tool in anyio.run(build_server(tools).list_tools)}

    assert set(listed) == {"start_project", "add_scope_line", "list_scope", "get_links"}
    add_line = listed["add_scope_line"].input_schema
    assert add_line["required"] == ["project_id", "edit_key", "title", "status"]
    assert add_line["properties"]["status"]["enum"] == ["included", "excluded", "done"]
    named_place, no_place = add_line["properties"]["place"]["anyOf"]
    assert no_place == {"type": "null"}
    assert named_place["enum"] == [
        "front_wall",
        "back_wall",
        "left_wall",
        "right_wall",
        "front_left_corner",
        "front_right_corner",
        "back_left_corner",
        "back_right_corner",
        "roof",
        "front_door",
    ]
