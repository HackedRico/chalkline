from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.buildings.service import AddressNotFound
from app.projects import service
from app.projects.models import Project
from app.projects.schemas import (
    LineCreate,
    LineUpdate,
    ProjectCreate,
    ProjectRead,
    QuestionCreate,
    RoomCreate,
)
from app.shared.db import get_session

router = APIRouter(prefix="/api/projects", tags=["projects"])

SessionDep = Annotated[Session, Depends(get_session)]


@contextmanager
def http_errors() -> Iterator[None]:
    try:
        yield
    except service.NotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(error)) from error
    except (service.InvalidScope, AddressNotFound) as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error


@router.post("", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, session: SessionDep) -> Project:
    with http_errors():
        return service.create_project(
            session,
            payload.address,
            payload.title,
            payload.contractor_name,
            payload.customer_name,
        )


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(project_id: str, session: SessionDep) -> Project:
    with http_errors():
        return service.get_project(session, project_id)


@router.post(
    "/{project_id}/rooms",
    response_model=ProjectRead,
    status_code=status.HTTP_201_CREATED,
)
def add_room(project_id: str, payload: RoomCreate, session: SessionDep) -> Project:
    with http_errors():
        return service.add_room(session, project_id, payload)


@router.delete("/{project_id}/rooms/{room_id}", response_model=ProjectRead)
def delete_room(project_id: str, room_id: str, session: SessionDep) -> Project:
    with http_errors():
        return service.delete_room(session, project_id, room_id)


@router.post(
    "/{project_id}/lines",
    response_model=ProjectRead,
    status_code=status.HTTP_201_CREATED,
)
def add_line(project_id: str, payload: LineCreate, session: SessionDep) -> Project:
    with http_errors():
        return service.add_line(session, project_id, payload)


@router.patch("/{project_id}/lines/{line_id}", response_model=ProjectRead)
def update_line(
    project_id: str, line_id: str, payload: LineUpdate, session: SessionDep
) -> Project:
    with http_errors():
        return service.update_line(session, project_id, line_id, payload)


@router.delete("/{project_id}/lines/{line_id}", response_model=ProjectRead)
def delete_line(project_id: str, line_id: str, session: SessionDep) -> Project:
    with http_errors():
        return service.delete_line(session, project_id, line_id)


@router.post(
    "/{project_id}/lines/{line_id}/questions",
    response_model=ProjectRead,
    status_code=status.HTTP_201_CREATED,
)
def ask(
    project_id: str, line_id: str, payload: QuestionCreate, session: SessionDep
) -> Project:
    with http_errors():
        return service.ask(session, project_id, line_id, payload)


@router.post("/{project_id}/agreement", response_model=ProjectRead)
def agree(project_id: str, session: SessionDep) -> Project:
    with http_errors():
        return service.agree(session, project_id)
