import string
from io import BytesIO
from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from PIL import ExifTags, Image

from app.projects import service
from conftest import pixel_size, solid_jpeg

HOUSE = "7403 Dartmouth Ave, College Park, MD"
ANCHOR = {"position": [-6.1, 5.9, 4.0], "normal": [0, 0, 1]}
ROT = solid_jpeg(1600, 1200, "sienna")
STAIN = solid_jpeg(900, 1600, "khaki")
JPEG = {"Content-Type": "image/jpeg"}
PHOTOS_PER_LINE = 20
MEGABYTE = 1024 * 1024
TRAILER = b"hidden after the end of the image"
GUESSPROOF_ID_CHARACTERS = 22
URL_SAFE = set(string.ascii_letters + string.digits + "-_")

type Json = dict[str, Any]


@pytest.fixture
def project(client: TestClient) -> Json:
    response = client.post(
        "/api/projects",
        json={
            "address": HOUSE,
            "title": "Trim repair",
            "contractor_name": "Harlan & Sons",
            "customer_name": "",
        },
    )
    assert response.status_code == 201
    return response.json()


@pytest.fixture
def editor(client: TestClient, project: Json) -> TestClient:
    client.headers["X-Edit-Key"] = project["edit_key"]
    return client


def add_line(editor: TestClient, project_id: str, **fields: Any) -> Json:
    response = editor.post(f"/api/projects/{project_id}/lines", json=fields)
    assert response.status_code == 201, response.json()
    return response.json()


def test_created_project_has_the_contract_shape(project: Json) -> None:
    assert project["id"].startswith("p_")
    assert project["title"] == "Trim repair"
    assert project["customer_name"] == ""
    assert project["created_at"].endswith("Z")
    assert project["agreed_at"] is None
    assert project["revision"] == 0
    assert (
        project["building"]["address"] == "7403 DARTMOUTH AVE, COLLEGE PARK, MD, 20740"
    )
    assert project["rooms"] == []
    assert project["lines"] == []
    assert project["included_total_cents"] == 0
    assert project["can_edit"] is True
    assert project["edit_key"].startswith("k_")


def test_a_project_id_is_too_long_to_guess(project: Json) -> None:
    random_part = project["id"].removeprefix("p_")

    assert len(random_part) >= GUESSPROOF_ID_CHARACTERS
    assert set(random_part) <= URL_SAFE


def test_project_round_trip_from_lines_to_agreement(
    editor: TestClient, project: Json
) -> None:
    project_id = project["id"]
    room = editor.post(
        f"/api/projects/{project_id}/rooms",
        json={"name": "Living room", "width_m": 5.2, "depth_m": 4.1, "height_m": 2.6},
    )
    assert room.status_code == 201
    room_id = room.json()["rooms"][0]["id"]

    add_line(
        editor,
        project_id,
        title="Replace the corner trim, front left",
        reason="Photo 2 shows rot along the bottom edge.",
        status="included",
        price_cents=45000,
        anchor=ANCHOR,
    )
    added = add_line(
        editor, project_id, title="Patch the ceiling", price_cents=12000, space=room_id
    )
    line_id = added["lines"][0]["id"]

    asked = editor.post(
        f"/api/projects/{project_id}/lines/{line_id}/questions",
        json={"text": "Is paint included?"},
    )
    assert asked.status_code == 201
    customer = TestClient(editor.app)
    agreed = customer.post(
        f"/api/projects/{project_id}/agreement",
        json={"revision": asked.json()["revision"]},
    )

    assert agreed.status_code == 200
    body = agreed.json()
    assert body["agreed_at"].endswith("Z")
    assert body["revision"] == 3
    assert body["included_total_cents"] == 57000
    first, second = body["lines"]
    assert (first["position"], second["position"]) == (1, 2)
    assert first["space"] == "exterior"
    assert first["anchor"] == {"position": [-6.1, 5.9, 4.0], "normal": [0.0, 0.0, 1.0]}
    assert second["space"] == room_id
    assert first["questions"][0]["author"] == "contractor"
    assert first["questions"][0]["id"].startswith("q_")
    assert customer.get(f"/api/projects/{project_id}").json() == body


def add_room(editor: TestClient, project_id: str, **fields: Any) -> Response:
    room = {"name": "Kitchen", "width_m": 3.7, "depth_m": 3.7, "height_m": 2.4}
    return editor.post(f"/api/projects/{project_id}/rooms", json=room | fields)


def test_a_room_has_a_kind_and_is_other_when_none_is_sent(
    editor: TestClient, project: Json
) -> None:
    add_room(editor, project["id"])
    added = add_room(editor, project["id"], kind="kitchen")

    assert added.status_code == 201
    assert [room["kind"] for room in added.json()["rooms"]] == ["other", "kitchen"]


def test_an_unknown_room_kind_is_422(editor: TestClient, project: Json) -> None:
    response = add_room(editor, project["id"], kind="garage")

    assert response.status_code == 422


def test_a_room_keeps_its_floor_and_its_spot_in_the_house(
    editor: TestClient, project: Json
) -> None:
    add_room(editor, project["id"])
    added = add_room(editor, project["id"], level=1, center=[0.5, -1.25])

    assert added.status_code == 201
    unplaced, placed = added.json()["rooms"]
    assert (unplaced["level"], unplaced["center"]) == (None, None)
    assert (placed["level"], placed["center"]) == (1, [0.5, -1.25])


def test_a_room_in_the_basement_is_allowed(editor: TestClient, project: Json) -> None:
    added = add_room(editor, project["id"], level=-1, center=[0, 0])

    assert added.status_code == 201


@pytest.mark.parametrize("place", [{"level": 0}, {"center": [0, 0]}])
def test_a_floor_without_a_spot_or_a_spot_without_a_floor_is_422(
    editor: TestClient, project: Json, place: Json
) -> None:
    response = add_room(editor, project["id"], **place)

    assert response.status_code == 422
    assert "`level` and `center` together" in response.json()["detail"]


@pytest.mark.parametrize("level", [-2, 2])
def test_a_floor_the_building_does_not_have_is_422_and_names_the_floors(
    editor: TestClient, project: Json, level: int
) -> None:
    response = add_room(editor, project["id"], level=level, center=[0, 0])

    assert response.status_code == 422
    assert "-1 for the basement or to a floor from 0 to 1" in response.json()["detail"]
    assert editor.get(f"/api/projects/{project['id']}").json()["rooms"] == []


def test_a_spot_outside_the_building_is_422_and_names_the_fix(
    editor: TestClient, project: Json
) -> None:
    response = add_room(editor, project["id"], level=0, center=[40, 40])

    assert response.status_code == 422
    assert "inside `building.footprint`" in response.json()["detail"]


@pytest.mark.parametrize("status", ["excluded", "done"])
def test_price_on_a_line_that_is_not_included_is_422(
    editor: TestClient, project: Json, status: str
) -> None:
    response = editor.post(
        f"/api/projects/{project['id']}/lines",
        json={"title": "Paint", "status": status, "price_cents": 100},
    )

    assert response.status_code == 422


def test_patching_a_price_onto_an_excluded_line_is_422(
    editor: TestClient, project: Json
) -> None:
    line_id = add_line(editor, project["id"], title="Paint", status="excluded")[
        "lines"
    ][0]["id"]

    response = editor.patch(
        f"/api/projects/{project['id']}/lines/{line_id}", json={"price_cents": 100}
    )

    assert response.status_code == 422


def test_line_in_an_unknown_space_is_422(editor: TestClient, project: Json) -> None:
    response = editor.post(
        f"/api/projects/{project['id']}/lines",
        json={"title": "Paint", "space": "r_nope00"},
    )

    assert response.status_code == 422


def test_a_line_carries_the_place_the_contractor_named(
    editor: TestClient, project: Json
) -> None:
    add_line(editor, project["id"], title="Replace the trim", place="front_left_corner")
    placed, clicked = add_line(editor, project["id"], title="Paint", anchor=ANCHOR)[
        "lines"
    ]

    assert (placed["place"], placed["anchor"]) == ("front_left_corner", None)
    assert clicked["place"] is None


def test_clicking_a_spot_replaces_the_named_place(
    editor: TestClient, project: Json
) -> None:
    line_id = add_line(editor, project["id"], title="Reshingle", place="roof")["lines"][
        0
    ]["id"]

    response = editor.patch(
        f"/api/projects/{project['id']}/lines/{line_id}", json={"anchor": ANCHOR}
    )

    line = response.json()["lines"][0]
    assert line["place"] is None
    assert line["anchor"]["position"] == ANCHOR["position"]


def test_a_place_chalkline_does_not_know_is_422(
    editor: TestClient, project: Json
) -> None:
    response = editor.post(
        f"/api/projects/{project['id']}/lines",
        json={"title": "Paint", "place": "the corner by the driveway"},
    )

    assert response.status_code == 422


BATHROOM_LAYOUT = {
    "openings": [
        {
            "side": "north",
            "kind": "door",
            "center": 0.6,
            "bottom": 0,
            "width": 0.76,
            "height": 2.03,
        }
    ],
    "fixtures": [
        {"name": "tub", "side": "west", "span": [0, 1.5]},
        {"name": "toilet", "side": "east", "span": [1.2, 1.95]},
    ],
}


def put_layout(
    editor: TestClient, project_id: str, room_id: str, layout: Json
) -> Response:
    return editor.put(f"/api/projects/{project_id}/rooms/{room_id}/layout", json=layout)


def test_a_room_has_no_layout_until_the_contractor_sets_one(
    editor: TestClient, project: Json
) -> None:
    room_id = add_room(editor, project["id"], kind="bathroom").json()["rooms"][0]["id"]

    saved = put_layout(editor, project["id"], room_id, BATHROOM_LAYOUT)

    assert add_room(editor, project["id"]).json()["rooms"][1]["layout"] is None
    assert saved.status_code == 200
    assert saved.json()["rooms"][0]["layout"] == BATHROOM_LAYOUT
    shown = editor.get(f"/api/projects/{project['id']}").json()
    assert shown["rooms"][0]["layout"] == BATHROOM_LAYOUT


def test_a_new_layout_replaces_the_old_one_and_clearing_it_goes_back_to_none(
    editor: TestClient, project: Json
) -> None:
    room_id = add_room(editor, project["id"]).json()["rooms"][0]["id"]
    put_layout(editor, project["id"], room_id, BATHROOM_LAYOUT)
    moved = BATHROOM_LAYOUT | {
        "fixtures": [{"name": "tub", "side": "south", "span": [2, 3.5]}]
    }

    replaced = put_layout(editor, project["id"], room_id, moved).json()
    cleared = editor.delete(f"/api/projects/{project['id']}/rooms/{room_id}/layout")

    assert replaced["rooms"][0]["layout"] == moved
    assert cleared.status_code == 200
    assert cleared.json()["rooms"][0]["layout"] is None
    assert cleared.json()["revision"] == replaced["revision"] + 1


@pytest.mark.parametrize(
    ("change", "fix"),
    [
        ({"fixtures": [{"name": "tub", "side": "north", "span": [3, 4]}]}, "`span`"),
        (
            {"openings": [BATHROOM_LAYOUT["openings"][0] | {"center": 3.5}]},
            "`center`",
        ),
        (
            {"openings": [BATHROOM_LAYOUT["openings"][0] | {"height": 2.5}]},
            "`height`",
        ),
    ],
)
def test_a_layout_past_the_walls_is_422_and_names_the_fix(
    editor: TestClient, project: Json, change: Json, fix: str
) -> None:
    room_id = add_room(editor, project["id"]).json()["rooms"][0]["id"]

    response = put_layout(editor, project["id"], room_id, BATHROOM_LAYOUT | change)

    assert response.status_code == 422
    assert fix in response.json()["detail"]
    shown = editor.get(f"/api/projects/{project['id']}").json()
    assert shown["rooms"][0]["layout"] is None


@pytest.mark.parametrize(
    "fixture",
    [
        {"name": "tub", "side": "west", "span": [1.5, 0]},
        {"name": "hot tub", "side": "west", "span": [0, 1.5]},
        {"name": "tub", "side": "up", "span": [0, 1.5]},
    ],
)
def test_a_fixture_that_cannot_be_drawn_is_422(
    editor: TestClient, project: Json, fixture: Json
) -> None:
    room_id = add_room(editor, project["id"]).json()["rooms"][0]["id"]

    response = put_layout(
        editor, project["id"], room_id, {"openings": [], "fixtures": [fixture]}
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    "layout",
    [
        {"openings": BATHROOM_LAYOUT["openings"] * 25, "fixtures": []},
        {"openings": [], "fixtures": BATHROOM_LAYOUT["fixtures"][:1] * 41},
    ],
)
def test_a_layout_with_too_many_pieces_is_422(
    editor: TestClient, project: Json, layout: Json
) -> None:
    room_id = add_room(editor, project["id"]).json()["rooms"][0]["id"]

    response = put_layout(editor, project["id"], room_id, layout)

    assert response.status_code == 422


def test_a_place_in_a_room_is_422_and_names_the_fix(
    editor: TestClient, project: Json
) -> None:
    room = editor.post(
        f"/api/projects/{project['id']}/rooms",
        json={"name": "Living room", "width_m": 5.2, "depth_m": 4.1, "height_m": 2.6},
    )
    room_id = room.json()["rooms"][0]["id"]
    lines = f"/api/projects/{project['id']}/lines"
    line_id = add_line(editor, project["id"], title="Ceiling", space=room_id)["lines"][
        0
    ]["id"]

    created = editor.post(
        lines, json={"title": "Paint", "space": room_id, "place": "roof"}
    )
    patched = editor.patch(f"{lines}/{line_id}", json={"place": "roof"})

    assert (created.status_code, patched.status_code) == (422, 422)
    assert '`space` to "exterior"' in created.json()["detail"]
    assert '`space` to "exterior"' in patched.json()["detail"]


@pytest.mark.parametrize(
    "body",
    [
        '{"title": "Trim", "anchor": {"position": [NaN, 0, 0], "normal": [0, 0, 1]}}',
        '{"title": "Trim", "anchor": {"position": [1e999, 0, 0], "normal": [0, 0, 1]}}',
    ],
)
def test_a_point_that_is_not_a_finite_number_is_422(
    editor: TestClient, project: Json, body: str
) -> None:
    response = editor.post(
        f"/api/projects/{project['id']}/lines",
        content=body,
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422
    assert "finite number" in response.json()["detail"]
    assert editor.get(f"/api/projects/{project['id']}").json()["lines"] == []


def test_a_room_with_an_endless_side_is_422(editor: TestClient, project: Json) -> None:
    response = editor.post(
        f"/api/projects/{project['id']}/rooms",
        content='{"name": "Hall", "width_m": Infinity, "depth_m": 2, "height_m": 2.4}',
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422
    assert "finite number" in response.json()["detail"]


def test_a_price_over_a_million_dollars_is_422_and_names_the_limit(
    editor: TestClient, project: Json
) -> None:
    response = editor.post(
        f"/api/projects/{project['id']}/lines",
        json={"title": "Trim", "price_cents": 10**19},
    )

    assert response.status_code == 422
    assert response.json()["detail"] == (
        "`price_cents`: Input should be less than or equal to 100000000."
    )


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/api/projects", {"address": HOUSE, "title": "x" * 201}),
        ("/api/projects", {"address": "7" * 201, "title": "Trim"}),
        (
            "/api/projects",
            {"address": HOUSE, "title": "Trim", "customer_name": "x" * 101},
        ),
        (
            "/api/projects/{id}/rooms",
            {"name": "x" * 101, "width_m": 3, "depth_m": 3, "height_m": 2.4},
        ),
        ("/api/projects/{id}/lines", {"title": "Trim", "reason": "x" * 2001}),
        ("/api/projects/{id}/lines/{line}/questions", {"text": "x" * 2001}),
    ],
)
def test_text_over_its_length_limit_is_422_and_names_the_field(
    editor: TestClient, project: Json, path: str, body: Json
) -> None:
    line_id = add_line(editor, project["id"], title="Paint")["lines"][0]["id"]

    response = editor.post(path.format(id=project["id"], line=line_id), json=body)

    assert response.status_code == 422
    assert "at most" in response.json()["detail"]
    assert response.json()["detail"].startswith("`")


def test_a_project_holds_a_limited_number_of_questions(
    client: TestClient, project: Json, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "MAX_QUESTIONS_PER_PROJECT", 2)
    key = {"X-Edit-Key": project["edit_key"]}
    lines = f"/api/projects/{project['id']}/lines"
    line_id = client.post(lines, json={"title": "Paint"}, headers=key).json()["lines"][
        0
    ]["id"]
    questions = f"{lines}/{line_id}/questions"
    for text in ("Is primer included?", "Which color?"):
        assert client.post(questions, json={"text": text}).status_code == 201

    refused = client.post(questions, json={"text": "And the trim?"})

    assert refused.status_code == 422
    assert refused.json()["detail"] == (
        "This job holds at most 2 questions. Talk the rest over in person."
    )


def test_a_json_body_over_64_kb_is_413_and_says_what_to_shorten(
    editor: TestClient, project: Json
) -> None:
    response = editor.post(
        f"/api/projects/{project['id']}/lines",
        json={"title": "Trim", "reason": "x" * 64 * 1024},
    )

    assert response.status_code == 413
    assert response.json()["detail"] == (
        "This request is larger than 64 KB. Shorten the text in it, then send it again."
    )


def test_patch_with_explicit_null_title_is_422(
    editor: TestClient, project: Json
) -> None:
    line_id = add_line(editor, project["id"], title="Paint")["lines"][0]["id"]

    response = editor.patch(
        f"/api/projects/{project['id']}/lines/{line_id}", json={"title": None}
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": "`title` cannot be null, leave it out instead."
    }


def test_a_body_that_is_not_json_is_422_and_names_no_field(
    editor: TestClient, project: Json
) -> None:
    response = editor.post(
        f"/api/projects/{project['id']}/lines",
        content='{"title": "Trim",',
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": "The body is not valid JSON. "
        "Check it for a missing quote, comma or bracket, then send it again."
    }


def test_a_missing_field_is_422_and_names_the_field(
    editor: TestClient, project: Json
) -> None:
    response = editor.post(f"/api/projects/{project['id']}/lines", json={})

    assert response.status_code == 422
    assert response.json() == {"detail": "`title`: Field required."}


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/api/projects/p_nope00"),
        ("post", "/api/projects/p_nope00/agreement"),
        ("delete", "/api/projects/{id}/rooms/r_nope00"),
        ("delete", "/api/projects/{id}/rooms/r_nope00/layout"),
        ("delete", "/api/projects/{id}/lines/l_nope00"),
        ("delete", "/api/projects/{id}/lines/l_nope00/photos/ph_nope00"),
        ("get", "/api/projects/{id}/lines/l_nope00/photos/ph_nope00.jpg"),
        ("get", "/api/projects/{id}/lines/l_nope00/photos/ph_nope00/thumbnail.jpg"),
    ],
)
def test_missing_resources_are_404(
    editor: TestClient, project: Json, method: str, path: str
) -> None:
    response = editor.request(
        method, path.format(id=project["id"]), json={"revision": 0}
    )

    assert response.status_code == 404
    assert "not found" in response.json()["detail"]


CHANGES = [
    ("post", "/api/projects/{id}/rooms"),
    ("delete", "/api/projects/{id}/rooms/r_nope00"),
    ("put", "/api/projects/{id}/rooms/r_nope00/layout"),
    ("delete", "/api/projects/{id}/rooms/r_nope00/layout"),
    ("post", "/api/projects/{id}/lines"),
    ("patch", "/api/projects/{id}/lines/l_nope00"),
    ("delete", "/api/projects/{id}/lines/l_nope00"),
    ("post", "/api/projects/{id}/lines/l_nope00/photos"),
    ("delete", "/api/projects/{id}/lines/l_nope00/photos/ph_nope00"),
]


@pytest.mark.parametrize(("method", "path"), CHANGES)
@pytest.mark.parametrize("headers", [{}, {"X-Edit-Key": "k_guess"}])
def test_changing_the_scope_without_the_edit_key_is_403(
    client: TestClient, project: Json, method: str, path: str, headers: dict[str, str]
) -> None:
    response = client.request(
        method, path.format(id=project["id"]), json={"title": "Paint"}, headers=headers
    )

    assert response.status_code == 403
    assert "contractor's link" in response.json()["detail"]
    assert client.get(f"/api/projects/{project['id']}").json()["lines"] == []


def test_reading_without_the_edit_key_is_view_only(
    client: TestClient, project: Json
) -> None:
    viewed = client.get(f"/api/projects/{project['id']}").json()
    opened = client.get(
        f"/api/projects/{project['id']}", headers={"X-Edit-Key": project["edit_key"]}
    ).json()

    assert viewed["can_edit"] is False
    assert opened["can_edit"] is True
    assert "edit_key" not in viewed
    assert "edit_key" not in opened


def test_a_question_without_the_edit_key_is_from_the_customer(
    client: TestClient, project: Json
) -> None:
    key = {"X-Edit-Key": project["edit_key"]}
    path = f"/api/projects/{project['id']}/lines"
    line_id = client.post(path, json={"title": "Paint"}, headers=key).json()["lines"][
        0
    ]["id"]

    client.post(f"{path}/{line_id}/questions", json={"text": "Is primer included?"})
    answered = client.post(
        f"{path}/{line_id}/questions", json={"text": "Yes."}, headers=key
    )

    authors = [q["author"] for q in answered.json()["lines"][0]["questions"]]
    assert authors == ["customer", "contractor"]


def test_the_customer_agrees_without_the_edit_key(
    client: TestClient, project: Json
) -> None:
    agreed = client.post(
        f"/api/projects/{project['id']}/agreement",
        json={"revision": project["revision"]},
    )

    assert agreed.status_code == 200
    assert agreed.json()["agreed_at"] is not None


def test_the_contractor_cannot_agree_for_the_customer(
    editor: TestClient, project: Json
) -> None:
    refused = editor.post(
        f"/api/projects/{project['id']}/agreement",
        json={"revision": project["revision"]},
    )

    assert refused.status_code == 403
    assert refused.json()["detail"] == (
        "Only the customer agrees to the scope. "
        "Send them the customer's link and they agree from there."
    )
    assert editor.get(f"/api/projects/{project['id']}").json()["agreed_at"] is None


def test_agreeing_to_a_scope_the_customer_never_saw_is_409(
    client: TestClient, project: Json
) -> None:
    key = {"X-Edit-Key": project["edit_key"]}
    lines = f"/api/projects/{project['id']}/lines"
    read = client.post(
        lines, json={"title": "Trim", "price_cents": 155000}, headers=key
    ).json()
    client.post(lines, json={"title": "Roof", "price_cents": 500000}, headers=key)

    refused = client.post(
        f"/api/projects/{project['id']}/agreement", json={"revision": read["revision"]}
    )

    assert refused.status_code == 409
    assert refused.json()["detail"] == (
        "The scope changed while you were reading it. Read it again, then agree."
    )
    now = client.get(f"/api/projects/{project['id']}").json()
    assert now["agreed_at"] is None
    assert now["included_total_cents"] == 655000


def test_agreeing_without_saying_which_revision_is_422(
    client: TestClient, project: Json
) -> None:
    response = client.post(f"/api/projects/{project['id']}/agreement")

    assert response.status_code == 422
    assert client.get(f"/api/projects/{project['id']}").json()["agreed_at"] is None


def photos_path(project: Json, line_id: str) -> str:
    return f"/api/projects/{project['id']}/lines/{line_id}/photos"


def add_photo(
    editor: TestClient, project: Json, line_id: str, jpeg: bytes = ROT
) -> Response:
    return editor.post(photos_path(project, line_id), content=jpeg, headers=JPEG)


@pytest.fixture
def line_id(editor: TestClient, project: Json) -> str:
    added = add_line(editor, project["id"], title="Replace the rotted corner board")
    return added["lines"][0]["id"]


def test_a_photo_added_to_a_line_is_listed_by_path_and_served_as_a_jpeg(
    editor: TestClient, project: Json, line_id: str
) -> None:
    added = add_photo(editor, project, line_id)

    assert added.status_code == 201
    (photo,) = added.json()["lines"][0]["photos"]
    assert photo["id"].startswith("ph_")
    assert photo == {
        "id": photo["id"],
        "url": f"{photos_path(project, line_id)}/{photo['id']}.jpg",
        "thumbnail_url": f"{photos_path(project, line_id)}/{photo['id']}/thumbnail.jpg",
    }
    served = editor.get(photo["url"])
    assert served.status_code == 200
    assert pixel_size(served.content) == pixel_size(ROT)
    assert served.headers["content-type"] == "image/jpeg"
    assert served.headers["cache-control"] == "private, max-age=31536000, immutable"


def located_jpeg_with_a_trailer() -> bytes:
    exif = Image.Exif()
    gps = exif.get_ifd(ExifTags.IFD.GPSInfo)
    gps[ExifTags.GPS.GPSLatitudeRef] = "N"
    gps[ExifTags.GPS.GPSLatitude] = (38.0, 58.0, 47.0)
    encoded = BytesIO()
    Image.new("RGB", (800, 600), "sienna").save(encoded, "JPEG", exif=exif)
    return encoded.getvalue() + TRAILER


def gps_of(jpeg: bytes) -> dict[int, object]:
    with Image.open(BytesIO(jpeg)) as photo:
        return dict(photo.getexif().get_ifd(ExifTags.IFD.GPSInfo))


def test_a_kept_photo_is_encoded_again_without_its_location_or_extra_bytes(
    editor: TestClient, project: Json, line_id: str
) -> None:
    sent = located_jpeg_with_a_trailer()

    added = add_photo(editor, project, line_id, sent).json()
    served = editor.get(added["lines"][0]["photos"][0]["url"])

    assert gps_of(sent) != {}
    assert gps_of(served.content) == {}
    assert TRAILER not in served.content
    assert pixel_size(served.content) == (800, 600)
    assert served.headers["x-content-type-options"] == "nosniff"


def test_a_photo_thumbnail_is_a_small_jpeg_browsers_may_keep(
    editor: TestClient, project: Json, line_id: str
) -> None:
    (photo,) = add_photo(editor, project, line_id).json()["lines"][0]["photos"]

    served = editor.get(photo["thumbnail_url"])

    assert served.status_code == 200
    assert served.headers["content-type"] == "image/jpeg"
    assert served.headers["cache-control"] == "private, max-age=31536000, immutable"
    assert pixel_size(served.content) == (320, 240)
    assert len(served.content) < len(ROT)


def test_a_line_without_photos_lists_none(editor: TestClient, project: Json) -> None:
    line = add_line(editor, project["id"], title="Paint")["lines"][0]

    assert line["photos"] == []


def test_the_customer_sees_a_photo_without_the_edit_key(
    client: TestClient, project: Json
) -> None:
    key = {"X-Edit-Key": project["edit_key"]}
    lines = f"/api/projects/{project['id']}/lines"
    line = client.post(lines, json={"title": "Paint"}, headers=key).json()["lines"][0]
    client.post(f"{lines}/{line['id']}/photos", content=STAIN, headers=key | JPEG)

    viewed = client.get(f"/api/projects/{project['id']}").json()

    (photo,) = viewed["lines"][0]["photos"]
    assert pixel_size(client.get(photo["url"]).content) == pixel_size(STAIN)


def test_adding_and_removing_a_photo_change_the_scope(
    editor: TestClient, project: Json, line_id: str
) -> None:
    customer = TestClient(editor.app)
    agreement = f"/api/projects/{project['id']}/agreement"
    before = customer.post(agreement, json={"revision": 1}).json()

    added = add_photo(editor, project, line_id).json()
    customer.post(agreement, json={"revision": added["revision"]})
    photo_id = added["lines"][0]["photos"][0]["id"]
    removed = editor.delete(f"{photos_path(project, line_id)}/{photo_id}").json()

    assert before["agreed_at"] is not None
    assert (added["agreed_at"], removed["agreed_at"]) == (None, None)
    assert (before["revision"], added["revision"], removed["revision"]) == (1, 2, 3)


def test_a_removed_photo_is_gone_from_the_line_and_from_its_path(
    editor: TestClient, project: Json, line_id: str
) -> None:
    add_photo(editor, project, line_id, ROT)
    rot, stain = add_photo(editor, project, line_id, STAIN).json()["lines"][0]["photos"]

    removed = editor.delete(f"{photos_path(project, line_id)}/{rot['id']}")

    assert removed.status_code == 200
    assert removed.json()["lines"][0]["photos"] == [stain]
    assert editor.get(rot["url"]).status_code == 404
    assert editor.get(rot["thumbnail_url"]).status_code == 404
    assert pixel_size(editor.get(stain["url"]).content) == pixel_size(STAIN)


def test_removing_a_line_removes_its_photos(
    editor: TestClient, project: Json, line_id: str
) -> None:
    photo = add_photo(editor, project, line_id).json()["lines"][0]["photos"][0]

    editor.delete(f"/api/projects/{project['id']}/lines/{line_id}")

    assert editor.get(photo["url"]).status_code == 404


def test_a_photo_that_is_not_sent_as_a_jpeg_is_415(
    editor: TestClient, project: Json, line_id: str
) -> None:
    response = editor.post(
        photos_path(project, line_id),
        content=ROT,
        headers={"Content-Type": "image/png"},
    )

    assert response.status_code == 415
    assert "`Content-Type` header set to `image/jpeg`" in response.json()["detail"]


def test_a_body_that_does_not_start_like_a_jpeg_is_422(
    editor: TestClient, project: Json, line_id: str
) -> None:
    response = add_photo(editor, project, line_id, b"GIF89a not a photo")

    assert response.status_code == 422
    assert "Save the photo as a JPEG" in response.json()["detail"]


def test_a_body_that_starts_like_a_jpeg_but_is_no_photo_is_422(
    editor: TestClient, project: Json, line_id: str
) -> None:
    response = add_photo(editor, project, line_id, b"\xff\xd8\xff not a photo")

    assert response.status_code == 422
    assert "Save the photo as a JPEG" in response.json()["detail"]


def test_a_photo_over_the_size_limit_is_413_and_one_at_the_limit_is_kept(
    editor: TestClient, project: Json, line_id: str
) -> None:
    at_the_limit = ROT.ljust(2 * MEGABYTE, b"\x00")

    kept = add_photo(editor, project, line_id, at_the_limit)
    refused = add_photo(editor, project, line_id, at_the_limit + b"\x00")

    assert kept.status_code == 201
    assert refused.status_code == 413
    assert "larger than 2 MB" in refused.json()["detail"]
    assert "Shrink it to 1600 pixels" in refused.json()["detail"]


def test_one_photo_more_than_a_line_holds_is_422(
    editor: TestClient, project: Json, line_id: str
) -> None:
    for _ in range(PHOTOS_PER_LINE):
        assert add_photo(editor, project, line_id).status_code == 201

    refused = add_photo(editor, project, line_id)

    assert refused.status_code == 422
    assert refused.json()["detail"] == (
        "A line holds at most 20 photos. Remove one, then add this one again."
    )
    line = editor.get(f"/api/projects/{project['id']}").json()["lines"][0]
    assert len(line["photos"]) == PHOTOS_PER_LINE


def test_a_refused_photo_leaves_the_line_and_the_revision_alone(
    editor: TestClient, project: Json, line_id: str
) -> None:
    add_photo(editor, project, line_id, b"not a photo")
    editor.post(photos_path(project, line_id), content=ROT)

    now = editor.get(f"/api/projects/{project['id']}").json()

    assert now["lines"][0]["photos"] == []
    assert now["revision"] == 1


def test_a_photo_for_a_missing_line_is_404(editor: TestClient, project: Json) -> None:
    response = add_photo(editor, project, "l_nope00")

    assert response.status_code == 404
    assert "not found" in response.json()["detail"]
