from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.notes import service
from app.notes.models import Note
from app.notes.schemas import NoteCreate, NoteRead
from app.shared.db import get_session

router = APIRouter(prefix="/api/notes", tags=["notes"])

SessionDep = Annotated[Session, Depends(get_session)]


@router.post("", response_model=NoteRead, status_code=status.HTTP_201_CREATED)
def create_note(payload: NoteCreate, session: SessionDep) -> Note:
    return service.create_note(session, payload.text)


@router.get("", response_model=list[NoteRead])
def list_notes(session: SessionDep) -> list[Note]:
    return service.list_notes(session)
