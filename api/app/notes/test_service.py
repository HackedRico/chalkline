from sqlalchemy.orm import Session

from app.notes import service


def test_list_notes_returns_created_notes_in_order(session: Session) -> None:
    service.create_note(session, "first")
    service.create_note(session, "second")

    assert [note.text for note in service.list_notes(session)] == ["first", "second"]
