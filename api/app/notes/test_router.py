from fastapi.testclient import TestClient


def test_created_note_appears_in_the_list(client: TestClient) -> None:
    created = client.post("/api/notes", json={"text": "buy milk"})

    assert created.status_code == 201
    assert client.get("/api/notes").json() == [
        {"id": created.json()["id"], "text": "buy milk"}
    ]


def test_empty_note_is_rejected(client: TestClient) -> None:
    assert client.post("/api/notes", json={"text": ""}).status_code == 422
