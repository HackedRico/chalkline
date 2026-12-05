from sqlalchemy import select
from sqlalchemy.orm import Session

from app.notes.models import Note


def create_note(session: Session, text: str) -> Note:
    note = Note(text=text)
    session.add(note)
    session.commit()
    return note


def list_notes(session: Session) -> list[Note]:
    return list(session.scalars(select(Note).order_by(Note.id)))
