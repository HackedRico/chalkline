from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import Response

HOUSE = "7403 Dartmouth Ave, College Park, MD"
ANCHOR = {"position": [-6.1, 5.9, 4.0], "normal": [0, 0, 1]}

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


def test_unmatched_address_is_422(client: TestClient) -> None:
    response = client.post(
        "/api/projects", json={"address": "nowhere at all", "title": "Trim repair"}
    )

    assert response.status_code == 422
    assert "street number and city" in response.json()["detail"]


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
    agreed = editor.post(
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
    assert editor.get(f"/api/projects/{project_id}").json() == body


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


def test_a_place_dry_fit_does_not_know_is_422(
    editor: TestClient, project: Json
) -> None:
    response = editor.post(
        f"/api/projects/{project['id']}/lines",
        json={"title": "Paint", "place": "the corner by the driveway"},
    )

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
    assert '`space` to "exterior"' in str(created.json()["detail"])
    assert '`space` to "exterior"' in patched.json()["detail"]


def test_patch_with_explicit_null_title_is_422(
    editor: TestClient, project: Json
) -> None:
    line_id = add_line(editor, project["id"], title="Paint")["lines"][0]["id"]

    response = editor.patch(
        f"/api/projects/{project['id']}/lines/{line_id}", json={"title": None}
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/api/projects/p_nope00"),
        ("post", "/api/projects/p_nope00/agreement"),
        ("delete", "/api/projects/{id}/rooms/r_nope00"),
        ("delete", "/api/projects/{id}/lines/l_nope00"),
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
    ("post", "/api/projects/{id}/lines"),
    ("patch", "/api/projects/{id}/lines/l_nope00"),
    ("delete", "/api/projects/{id}/lines/l_nope00"),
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
