from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    Header,
    HTTPException,
    Request,
    Response,
    status,
)
from sqlalchemy.orm import Session

from app.buildings.service import SourcesUnavailable
from app.projects import service
from app.projects.models import Project
from app.projects.schemas import (
    PHOTO_NOT_A_JPEG,
    AgreementCreate,
    LineCreate,
    LineUpdate,
    ProjectCreate,
    ProjectCreated,
    ProjectRead,
    QuestionCreate,
    RoomCreate,
    RoomLayout,
)
from app.shared.db import get_session

router = APIRouter(prefix="/api/projects", tags=["projects"])

SessionDep = Annotated[Session, Depends(get_session)]
EditKey = Annotated[str | None, Header(alias="X-Edit-Key")]

JPEG = "image/jpeg"
JPEG_START = b"\xff\xd8\xff"
MAX_PHOTO_MEGABYTES = 2
MAX_PHOTO_BYTES = MAX_PHOTO_MEGABYTES * 1024 * 1024
PHOTO_CACHE = "private, max-age=31536000, immutable"
PHOTO_NEEDS_JPEG_TYPE = (
    f"Send the photo as a JPEG, with the `Content-Type` header set to `{JPEG}`."
)
PHOTO_TOO_LARGE = (
    f"This photo is larger than {MAX_PHOTO_MEGABYTES} MB. "
    "Shrink it to 1600 pixels on its long side, then send it again."
)
JPEG_REQUEST_BODY = {
    "requestBody": {
        "required": True,
        "content": {JPEG: {"schema": {"type": "string", "format": "binary"}}},
    }
}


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
    except (
        service.InvalidScope,
        service.RoomOutOfPlace,
        service.UnreadablePhoto,
        service.LayoutOutOfRoom,
    ) as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    except SourcesUnavailable as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(error)) from error


def require_edit_key(
    project_id: str, session: SessionDep, edit_key: EditKey = None
) -> None:
    with http_errors():
        service.require_edit_key(session, project_id, edit_key)


EDITORS_ONLY = [Depends(require_edit_key)]


async def read_to_the_end_keeping(request: Request, kept_bytes: int) -> bytes:
    kept = bytearray()
    async for chunk in request.stream():
        kept += chunk[: kept_bytes - len(kept)]
    return bytes(kept)


async def jpeg_body(request: Request) -> bytes:
    body = await read_to_the_end_keeping(request, MAX_PHOTO_BYTES + 1)
    media_type = request.headers.get("content-type", "").partition(";")[0].strip()
    if media_type.lower() != JPEG:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, PHOTO_NEEDS_JPEG_TYPE
        )
    if len(body) > MAX_PHOTO_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, PHOTO_TOO_LARGE)
    if not body.startswith(JPEG_START):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, PHOTO_NOT_A_JPEG)
    return body


JpegBody = Annotated[bytes, Depends(jpeg_body)]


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
            payload.picked,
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


@router.put("/{project_id}/rooms/{room_id}/layout", dependencies=EDITORS_ONLY)
def set_room_layout(
    project_id: str,
    room_id: str,
    payload: RoomLayout,
    session: SessionDep,
    edit_key: EditKey = None,
) -> ProjectRead:
    with http_errors():
        return shown_to(
            edit_key, service.set_room_layout(session, project_id, room_id, payload)
        )


@router.delete("/{project_id}/rooms/{room_id}/layout", dependencies=EDITORS_ONLY)
def clear_room_layout(
    project_id: str, room_id: str, session: SessionDep, edit_key: EditKey = None
) -> ProjectRead:
    with http_errors():
        return shown_to(
            edit_key, service.clear_room_layout(session, project_id, room_id)
        )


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
    "/{project_id}/lines/{line_id}/photos",
    status_code=status.HTTP_201_CREATED,
    dependencies=EDITORS_ONLY,
    openapi_extra=JPEG_REQUEST_BODY,
)
def add_photo(
    project_id: str,
    line_id: str,
    jpeg: JpegBody,
    session: SessionDep,
    edit_key: EditKey = None,
) -> ProjectRead:
    with http_errors():
        return shown_to(edit_key, service.add_photo(session, project_id, line_id, jpeg))


@router.delete(
    "/{project_id}/lines/{line_id}/photos/{photo_id}", dependencies=EDITORS_ONLY
)
def delete_photo(
    project_id: str,
    line_id: str,
    photo_id: str,
    session: SessionDep,
    edit_key: EditKey = None,
) -> ProjectRead:
    with http_errors():
        return shown_to(
            edit_key, service.delete_photo(session, project_id, line_id, photo_id)
        )


@router.get(
    "/{project_id}/lines/{line_id}/photos/{photo_id}.jpg", response_class=Response
)
def get_photo(
    project_id: str, line_id: str, photo_id: str, session: SessionDep
) -> Response:
    with http_errors():
        jpeg = service.photo_jpeg(session, project_id, line_id, photo_id)
    return Response(jpeg, media_type=JPEG, headers={"Cache-Control": PHOTO_CACHE})


@router.get(
    "/{project_id}/lines/{line_id}/photos/{photo_id}/thumbnail.jpg",
    response_class=Response,
)
def get_photo_thumbnail(
    project_id: str, line_id: str, photo_id: str, session: SessionDep
) -> Response:
    with http_errors():
        jpeg = service.photo_thumbnail(session, project_id, line_id, photo_id)
    return Response(jpeg, media_type=JPEG, headers={"Cache-Control": PHOTO_CACHE})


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
