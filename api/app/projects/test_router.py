from typing import Any

import pytest
from fastapi.testclient import TestClient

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


def add_line(client: TestClient, project_id: str, **fields: Any) -> Json:
    response = client.post(f"/api/projects/{project_id}/lines", json=fields)
    assert response.status_code == 201, response.json()
    return response.json()


def test_created_project_has_the_contract_shape(project: Json) -> None:
    assert project["id"].startswith("p_")
    assert project["title"] == "Trim repair"
    assert project["customer_name"] == ""
    assert project["created_at"].endswith("Z")
    assert project["agreed_at"] is None
    assert (
        project["building"]["address"] == "7403 DARTMOUTH AVE, COLLEGE PARK, MD, 20740"
    )
    assert project["rooms"] == []
    assert project["lines"] == []
    assert project["included_total_cents"] == 0


def test_unmatched_address_is_422(client: TestClient) -> None:
    response = client.post(
        "/api/projects", json={"address": "nowhere at all", "title": "Trim repair"}
    )

    assert response.status_code == 422
    assert "street number and city" in response.json()["detail"]


def test_project_round_trip_from_lines_to_agreement(
    client: TestClient, project: Json
) -> None:
    project_id = project["id"]
    room = client.post(
        f"/api/projects/{project_id}/rooms",
        json={"name": "Living room", "width_m": 5.2, "depth_m": 4.1, "height_m": 2.6},
    )
    assert room.status_code == 201
    room_id = room.json()["rooms"][0]["id"]

    add_line(
        client,
        project_id,
        title="Replace the corner trim, front left",
        reason="Photo 2 shows rot along the bottom edge.",
        status="included",
        price_cents=45000,
        anchor=ANCHOR,
    )
    added = add_line(
        client, project_id, title="Patch the ceiling", price_cents=12000, space=room_id
    )
    line_id = added["lines"][0]["id"]

    asked = client.post(
        f"/api/projects/{project_id}/lines/{line_id}/questions",
        json={"author": "customer", "text": "Is paint included?"},
    )
    assert asked.status_code == 201
    agreed = client.post(f"/api/projects/{project_id}/agreement")

    assert agreed.status_code == 200
    body = agreed.json()
    assert body["agreed_at"].endswith("Z")
    assert body["included_total_cents"] == 57000
    first, second = body["lines"]
    assert (first["position"], second["position"]) == (1, 2)
    assert first["space"] == "exterior"
    assert first["anchor"] == {"position": [-6.1, 5.9, 4.0], "normal": [0.0, 0.0, 1.0]}
    assert second["space"] == room_id
    assert first["questions"][0]["author"] == "customer"
    assert first["questions"][0]["id"].startswith("q_")
    assert client.get(f"/api/projects/{project_id}").json() == body


@pytest.mark.parametrize("status", ["excluded", "done"])
def test_price_on_a_line_that_is_not_included_is_422(
    client: TestClient, project: Json, status: str
) -> None:
    response = client.post(
        f"/api/projects/{project['id']}/lines",
        json={"title": "Paint", "status": status, "price_cents": 100},
    )

    assert response.status_code == 422


def test_patching_a_price_onto_an_excluded_line_is_422(
    client: TestClient, project: Json
) -> None:
    line_id = add_line(client, project["id"], title="Paint", status="excluded")[
        "lines"
    ][0]["id"]

    response = client.patch(
        f"/api/projects/{project['id']}/lines/{line_id}", json={"price_cents": 100}
    )

    assert response.status_code == 422


def test_line_in_an_unknown_space_is_422(client: TestClient, project: Json) -> None:
    response = client.post(
        f"/api/projects/{project['id']}/lines",
        json={"title": "Paint", "space": "r_nope00"},
    )

    assert response.status_code == 422


def test_patch_with_explicit_null_title_is_422(
    client: TestClient, project: Json
) -> None:
    line_id = add_line(client, project["id"], title="Paint")["lines"][0]["id"]

    response = client.patch(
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
    client: TestClient, project: Json, method: str, path: str
) -> None:
    response = client.request(method, path.format(id=project["id"]))

    assert response.status_code == 404
    assert "not found" in response.json()["detail"]
