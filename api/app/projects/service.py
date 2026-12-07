import hashlib
import hmac
import secrets
from io import BytesIO
from typing import Any

from fastapi import status
from PIL import Image, ImageOps
from sqlalchemy import ColumnElement, ScalarSelect, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.buildings import service as buildings
from app.projects.models import (
    EXTERIOR,
    INCLUDED,
    Layout,
    Line,
    LinePhoto,
    LinePhotoThumbnail,
    Project,
    Question,
    Room,
    utc_now,
)
from app.projects.schemas import (
    Author,
    LineCreate,
    LineUpdate,
    RoomCreate,
    RoomLayout,
)
from app.shared.errors import DomainError

EDIT_KEY_BYTES = 16
BASEMENT_LEVEL = -1
THUMBNAIL_LONG_SIDE_PX = 320
THUMBNAIL_JPEG_QUALITY = 75
PHOTO_JPEG_QUALITY = 90
MAX_PHOTO_MEGAPIXELS = 40
LAYOUT_TOLERANCE_M = 0.001
MAX_PHOTOS_PER_LINE = 20
MAX_QUESTIONS_PER_PROJECT = 500
LINE_IS_FULL = (
    f"A line holds at most {MAX_PHOTOS_PER_LINE} photos. "
    "Remove one, then add this one again."
)
PHOTO_NOT_A_JPEG = (
    "This file is not a JPEG. Save the photo as a JPEG, then send it again."
)
PHOTO_HAS_TOO_MANY_PIXELS = (
    f"This photo has more than {MAX_PHOTO_MEGAPIXELS} megapixels. "
    "Shrink it to 1600 pixels on its long side, then send it again."
)
PRICE_NEEDS_INCLUDED = "Only included lines take a price, set `price_cents` to null."
PLACE_NEEDS_EXTERIOR = (
    "A named place is on the outside of the building, "
    f'set `space` to "{EXTERIOR}" or `place` to null.'
)


class NotFound(DomainError):
    status_code = status.HTTP_404_NOT_FOUND


class InvalidScope(DomainError):
    pass


class RoomOutOfPlace(DomainError):
    pass


class LayoutOutOfRoom(DomainError):
    pass


class EditNotAllowed(DomainError):
    status_code = status.HTTP_403_FORBIDDEN


class AgreementNotAllowed(DomainError):
    status_code = status.HTTP_403_FORBIDDEN


class ScopeChanged(DomainError):
    status_code = status.HTTP_409_CONFLICT


class UnreadablePhoto(DomainError):
    pass


class TooManyQuestions(DomainError):
    pass


def can_edit(project: Project, edit_key: str | None) -> bool:
    return edit_key is not None and hmac.compare_digest(
        project.edit_key_hash, _digest(edit_key)
    )


def require_edit_key(session: Session, project_id: str, edit_key: str | None) -> None:
    if not can_edit(get_project(session, project_id), edit_key):
        raise EditNotAllowed(
            "This link can view the scope but not change it. "
            "Open the contractor's link to make changes."
        )


def create_project(
    session: Session,
    address: str,
    title: str,
    contractor_name: str,
    customer_name: str,
    picked: buildings.PickedPoint | None = None,
) -> tuple[Project, str]:
    spot = None if picked is None else picked.lon_lat
    edit_key = f"k_{secrets.token_urlsafe(EDIT_KEY_BYTES)}"
    project = Project(
        title=title,
        edit_key_hash=_digest(edit_key),
        contractor_name=contractor_name,
        customer_name=customer_name,
        building=buildings.find_or_create(session, address, spot),
    )
    session.add(project)
    session.commit()
    return project, edit_key


def get_project(
    session: Session, project_id: str, *, for_update: bool = False
) -> Project:
    project = session.get(Project, project_id, with_for_update=for_update)
    if project is None:
        raise NotFound(f"Project {project_id} not found, check the project id.")
    return project


def add_room(session: Session, project_id: str, draft: RoomCreate) -> Project:
    project = get_project(session, project_id)
    _check_room_place(project.building, draft)
    project.rooms.append(Room(**draft.model_dump(mode="json")))
    return _scope_changed(session, project)


def delete_room(session: Session, project_id: str, room_id: str) -> Project:
    project = get_project(session, project_id)
    room = _room(project, room_id)
    for line in project.lines:
        if line.space == room.id:
            line.space = EXTERIOR
            line.anchor = None
    project.rooms.remove(room)
    return _scope_changed(session, project)


def set_room_layout(
    session: Session, project_id: str, room_id: str, layout: RoomLayout
) -> Project:
    project = get_project(session, project_id)
    room = _room(project, room_id)
    _check_layout_fits(room, layout)
    stored = layout.model_dump(mode="json")
    if room.layout is not None and _stored(room.layout) == stored:
        return project
    if room.layout is None:
        room.layout = Layout(**stored)
    else:
        room.layout.openings = stored["openings"]
        room.layout.fixtures = stored["fixtures"]
    return _scope_changed(session, project)


def clear_room_layout(session: Session, project_id: str, room_id: str) -> Project:
    project = get_project(session, project_id)
    room = _room(project, room_id)
    if room.layout is None:
        return project
    room.layout = None
    return _scope_changed(session, project)


def _stored(layout: Layout) -> dict[str, Any]:
    return {"openings": layout.openings, "fixtures": layout.fixtures}


def add_line(session: Session, project_id: str, draft: LineCreate) -> Project:
    project = get_project(session, project_id, for_update=True)
    _check_line(project, draft.status, draft.price_cents, draft.space, draft.place)
    project.lines.append(
        Line(
            position=_next_position(project),
            title=draft.title,
            reason=draft.reason,
            status=draft.status,
            price_cents=draft.price_cents,
            space=draft.space,
            anchor=draft.anchor.model_dump(mode="json") if draft.anchor else None,
            place=draft.place,
        )
    )
    return _scope_changed(session, project)


def update_line(
    session: Session, project_id: str, line_id: str, changes: LineUpdate
) -> Project:
    project = get_project(session, project_id)
    line = _line(project, line_id)
    fields = changes.model_dump(mode="json", exclude_unset=True)
    if fields.get("status", line.status) != INCLUDED:
        fields.setdefault("price_cents", None)
    moves = "space" in fields and fields["space"] != line.space
    if moves:
        fields.setdefault("anchor", None)
    if moves or fields.get("anchor") is not None:
        fields.setdefault("place", None)
    _check_line(
        project,
        fields.get("status", line.status),
        fields.get("price_cents", line.price_cents),
        fields.get("space", line.space),
        fields.get("place", line.place),
    )
    for name, value in fields.items():
        setattr(line, name, value)
    return _scope_changed(session, project)


def delete_line(session: Session, project_id: str, line_id: str) -> Project:
    project = get_project(session, project_id, for_update=True)
    project.lines.remove(_line(project, line_id))
    for position, line in enumerate(project.lines, start=1):
        line.position = position
    return _scope_changed(session, project)


def add_photo(session: Session, project_id: str, line_id: str, jpeg: bytes) -> Project:
    project = get_project(session, project_id)
    line = _line(project, line_id)
    if len(line.photos) >= MAX_PHOTOS_PER_LINE:
        raise InvalidScope(LINE_IS_FULL)
    photo = _decoded(jpeg)
    thumbnail = LinePhotoThumbnail(jpeg=_thumbnail_of(photo))
    line.photos.append(
        LinePhoto(jpeg=_encoded(photo, PHOTO_JPEG_QUALITY), thumbnail=thumbnail)
    )
    return _scope_changed(session, project)


def delete_photo(
    session: Session, project_id: str, line_id: str, photo_id: str
) -> Project:
    project = get_project(session, project_id)
    line = _line(project, line_id)
    line.photos.remove(_photo(line, photo_id))
    return _scope_changed(session, project)


def photo_jpeg(session: Session, project_id: str, line_id: str, photo_id: str) -> bytes:
    jpeg = session.scalar(
        select(LinePhoto.jpeg)
        .join(Line)
        .where(*_photo_at(project_id, line_id, photo_id))
    )
    if jpeg is None:
        raise NotFound(f"Photo {photo_id} not found on line {line_id}.")
    return jpeg


def photo_thumbnail(
    session: Session, project_id: str, line_id: str, photo_id: str
) -> bytes:
    photo = session.scalar(
        select(LinePhoto).join(Line).where(*_photo_at(project_id, line_id, photo_id))
    )
    if photo is None:
        raise NotFound(f"Photo {photo_id} not found on line {line_id}.")
    if photo.thumbnail is not None:
        return photo.thumbnail.jpeg
    jpeg = _thumbnail_of(_decoded(photo.jpeg))
    photo.thumbnail = LinePhotoThumbnail(jpeg=jpeg)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
    return jpeg


def ask(
    session: Session, project_id: str, line_id: str, edit_key: str | None, text: str
) -> Project:
    project = get_project(session, project_id)
    if sum(len(line.questions) for line in project.lines) >= MAX_QUESTIONS_PER_PROJECT:
        raise TooManyQuestions(
            f"This job holds at most {MAX_QUESTIONS_PER_PROJECT} questions. "
            "Talk the rest over in person."
        )
    author: Author = "contractor" if can_edit(project, edit_key) else "customer"
    _line(project, line_id).questions.append(Question(author=author, text=text))
    session.commit()
    return project


def agree(
    session: Session, project_id: str, edit_key: str | None, revision: int
) -> Project:
    project = get_project(session, project_id)
    if can_edit(project, edit_key):
        raise AgreementNotAllowed(
            "Only the customer agrees to the scope. "
            "Send them the customer's link and they agree from there."
        )
    agreed = session.execute(
        update(Project)
        .where(Project.id == project.id, Project.revision == revision)
        .values(agreed_at=utc_now())
    )
    session.commit()
    if agreed.rowcount == 0:
        raise ScopeChanged(
            "The scope changed while you were reading it. Read it again, then agree."
        )
    session.refresh(project)
    return project


def _digest(edit_key: str) -> str:
    return hashlib.sha256(edit_key.encode()).hexdigest()


def _next_position(project: Project) -> ScalarSelect[int]:
    return (
        select(func.coalesce(func.max(Line.position), 0) + 1)
        .where(Line.project_id == project.id)
        .scalar_subquery()
    )


def _scope_changed(session: Session, project: Project) -> Project:
    project.agreed_at = None
    project.revision = Project.revision + 1
    session.commit()
    return project


def _room(project: Project, room_id: str) -> Room:
    for room in project.rooms:
        if room.id == room_id:
            return room
    raise NotFound(f"Room {room_id} not found in project {project.id}.")


def _line(project: Project, line_id: str) -> Line:
    for line in project.lines:
        if line.id == line_id:
            return line
    raise NotFound(f"Line {line_id} not found in project {project.id}.")


def _photo(line: Line, photo_id: str) -> LinePhoto:
    for photo in line.photos:
        if photo.id == photo_id:
            return photo
    raise NotFound(f"Photo {photo_id} not found on line {line.id}.")


def _photo_at(
    project_id: str, line_id: str, photo_id: str
) -> tuple[ColumnElement[bool], ...]:
    return (
        LinePhoto.id == photo_id,
        Line.id == line_id,
        Line.project_id == project_id,
    )


def _decoded(jpeg: bytes) -> Image.Image:
    try:
        with Image.open(BytesIO(jpeg)) as photo:
            if photo.width * photo.height > MAX_PHOTO_MEGAPIXELS * 1_000_000:
                raise UnreadablePhoto(PHOTO_HAS_TOO_MANY_PIXELS)
            return ImageOps.exif_transpose(photo).convert("RGB")
    except (OSError, Image.DecompressionBombError) as error:
        raise UnreadablePhoto(PHOTO_NOT_A_JPEG) from error


def _thumbnail_of(photo: Image.Image) -> bytes:
    small = photo.copy()
    small.thumbnail((THUMBNAIL_LONG_SIDE_PX, THUMBNAIL_LONG_SIDE_PX))
    return _encoded(small, THUMBNAIL_JPEG_QUALITY)


def _encoded(photo: Image.Image, quality: int) -> bytes:
    encoded = BytesIO()
    photo.save(encoded, "JPEG", quality=quality, optimize=True)
    return encoded.getvalue()


def _check_room_place(building: buildings.Building, draft: RoomCreate) -> None:
    if draft.level is None or draft.center is None:
        return
    top_level = building.levels - 1
    if not BASEMENT_LEVEL <= draft.level <= top_level:
        raise RoomOutOfPlace(
            f"This building has no floor {draft.level}, set `level` to "
            f"{BASEMENT_LEVEL} for the basement or to a floor from 0 to {top_level}."
        )
    if not buildings.footprint_contains(building, draft.center):
        raise RoomOutOfPlace(
            "The room's `center` is outside the building, "
            "set it to a point inside `building.footprint`."
        )


def _check_layout_fits(room: Room, layout: RoomLayout) -> None:
    for opening in layout.openings:
        length = _wall_length(room, opening.side)
        half = opening.width / 2
        if opening.center - half < -LAYOUT_TOLERANCE_M or (
            opening.center + half > length + LAYOUT_TOLERANCE_M
        ):
            raise LayoutOutOfRoom(
                f"The {opening.kind} on the {opening.side} wall runs past the wall. "
                f"Keep `center` within half its `width` of 0 and {length} m."
            )
        if opening.bottom + opening.height > room.height_m + LAYOUT_TOLERANCE_M:
            raise LayoutOutOfRoom(
                f"The {opening.kind} on the {opening.side} wall is taller than the "
                f"room. Keep `bottom` plus `height` at {room.height_m} m or less."
            )
    for fixture in layout.fixtures:
        length = _wall_length(room, fixture.side)
        if fixture.span[1] > length + LAYOUT_TOLERANCE_M:
            raise LayoutOutOfRoom(
                f"The {fixture.name} on the {fixture.side} wall runs past the wall. "
                f"Keep `span` between 0 and {length} m."
            )


def _wall_length(room: Room, side: str) -> float:
    return room.width_m if side in ("north", "south") else room.depth_m


def _check_line(
    project: Project,
    status: str,
    price_cents: int | None,
    space: str,
    place: str | None,
) -> None:
    if status != INCLUDED and price_cents is not None:
        raise InvalidScope(PRICE_NEEDS_INCLUDED)
    _check_space(project, space)
    if place is not None and space != EXTERIOR:
        raise InvalidScope(PLACE_NEEDS_EXTERIOR)


def _check_space(project: Project, space: str) -> None:
    if space != EXTERIOR and space not in {room.id for room in project.rooms}:
        raise InvalidScope(
            f"Space {space} is not a room of this project, "
            f'use "{EXTERIOR}" or a room id.'
        )
