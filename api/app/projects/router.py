from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.buildings.service import AddressNotFound
from app.projects import service
from app.projects.models import Project
from app.projects.schemas import (
    AgreementCreate,
    LineCreate,
    LineUpdate,
    ProjectCreate,
    ProjectCreated,
    ProjectRead,
    QuestionCreate,
    RoomCreate,
)
from app.shared.db import get_session

router = APIRouter(prefix="/api/projects", tags=["projects"])

SessionDep = Annotated[Session, Depends(get_session)]
EditKey = Annotated[str | None, Header(alias="X-Edit-Key")]


@contextmanager
def http_errors() -> Iterator[None]:
    try:
        yield
    except service.NotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(error)) from error
    except service.EditNotAllowed as error:
        raise HTTPException(status.HTTP_403_FORBIDDEN, str(error)) from error
    except service.ScopeChanged as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except (service.InvalidScope, AddressNotFound) as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error


def require_edit_key(
    project_id: str, session: SessionDep, edit_key: EditKey = None
) -> None:
    with http_errors():
        service.require_edit_key(session, project_id, edit_key)


EDITORS_ONLY = [Depends(require_edit_key)]


def shown_to(edit_key: str | None, project: Project) -> ProjectRead:
    return ProjectRead.model_validate(project).model_copy(
        update={"can_edit": service.can_edit(project, edit_key)}
    )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, session: SessionDep) -> ProjectCreated:
    edit_key = service.new_edit_key()
    with http_errors():
        project = service.create_project(
            session,
            payload.address,
            payload.title,
            payload.contractor_name,
            payload.customer_name,
            edit_key,
        )
    return ProjectCreated(**shown_to(edit_key, project).model_dump(), edit_key=edit_key)


@router.get("/{project_id}")
def get_project(
    project_id: str, session: SessionDep, edit_key: EditKey = None
) -> ProjectRead:
    with http_errors():
        return shown_to(edit_key, service.get_project(session, project_id))


@router.post(
    "/{project_id}/rooms",
    status_code=status.HTTP_201_CREATED,
    dependencies=EDITORS_ONLY,
)
def add_room(
    project_id: str, payload: RoomCreate, session: SessionDep, edit_key: EditKey = None
) -> ProjectRead:
    with http_errors():
        return shown_to(edit_key, service.add_room(session, project_id, payload))


@router.delete("/{project_id}/rooms/{room_id}", dependencies=EDITORS_ONLY)
def delete_room(
    project_id: str, room_id: str, session: SessionDep, edit_key: EditKey = None
) -> ProjectRead:
    with http_errors():
        return shown_to(edit_key, service.delete_room(session, project_id, room_id))


@router.post(
    "/{project_id}/lines",
    status_code=status.HTTP_201_CREATED,
    dependencies=EDITORS_ONLY,
)
def add_line(
    project_id: str, payload: LineCreate, session: SessionDep, edit_key: EditKey = None
) -> ProjectRead:
    with http_errors():
        return shown_to(edit_key, service.add_line(session, project_id, payload))


@router.patch("/{project_id}/lines/{line_id}", dependencies=EDITORS_ONLY)
def update_line(
    project_id: str,
    line_id: str,
    payload: LineUpdate,
    session: SessionDep,
    edit_key: EditKey = None,
) -> ProjectRead:
    with http_errors():
        return shown_to(
            edit_key, service.update_line(session, project_id, line_id, payload)
        )


@router.delete("/{project_id}/lines/{line_id}", dependencies=EDITORS_ONLY)
def delete_line(
    project_id: str, line_id: str, session: SessionDep, edit_key: EditKey = None
) -> ProjectRead:
    with http_errors():
        return shown_to(edit_key, service.delete_line(session, project_id, line_id))


@router.post(
    "/{project_id}/lines/{line_id}/questions", status_code=status.HTTP_201_CREATED
)
def ask(
    project_id: str,
    line_id: str,
    payload: QuestionCreate,
    session: SessionDep,
    edit_key: EditKey = None,
) -> ProjectRead:
    with http_errors():
        project = service.get_project(session, project_id)
        author = "contractor" if service.can_edit(project, edit_key) else "customer"
        return shown_to(
            edit_key, service.ask(session, project_id, line_id, author, payload.text)
        )


@router.post("/{project_id}/agreement")
def agree(
    project_id: str,
    payload: AgreementCreate,
    session: SessionDep,
    edit_key: EditKey = None,
) -> ProjectRead:
    with http_errors():
        return shown_to(edit_key, service.agree(session, project_id, payload.revision))
