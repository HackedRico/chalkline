from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.buildings.service import Building
from app.shared.db import Base
from app.shared.ids import new_id

EXTERIOR = "exterior"
INCLUDED = "included"
OTHER_ROOM = "other"


def utc_now() -> datetime:
    return datetime.now(UTC)


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: new_id("p"))
    title: Mapped[str]
    contractor_name: Mapped[str]
    customer_name: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now
    )
    agreed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revision: Mapped[int] = mapped_column(default=0)
    edit_key_hash: Mapped[str]
    building_id: Mapped[str] = mapped_column(ForeignKey("buildings.id"))
    building: Mapped[Building] = relationship()
    rooms: Mapped[list[Room]] = relationship(
        order_by="Room.created_at", cascade="all, delete-orphan"
    )
    lines: Mapped[list[Line]] = relationship(
        order_by="Line.position", cascade="all, delete-orphan"
    )

    @property
    def included_total_cents(self) -> int:
        return sum(
            line.price_cents or 0 for line in self.lines if line.status == INCLUDED
        )


class Room(Base):
    __tablename__ = "rooms"

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: new_id("r"))
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"))
    name: Mapped[str]
    kind: Mapped[str] = mapped_column(default=OTHER_ROOM)
    width_m: Mapped[float]
    depth_m: Mapped[float]
    height_m: Mapped[float]
    level: Mapped[int | None]
    center: Mapped[list[float] | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now
    )
    layout: Mapped[Layout | None] = relationship(cascade="all, delete-orphan")


class Layout(Base):
    __tablename__ = "room_layouts"

    room_id: Mapped[str] = mapped_column(ForeignKey("rooms.id"), primary_key=True)
    openings: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    fixtures: Mapped[list[dict[str, Any]]] = mapped_column(JSON)


class Line(Base):
    __tablename__ = "lines"

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: new_id("l"))
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"))
    position: Mapped[int]
    title: Mapped[str]
    reason: Mapped[str]
    status: Mapped[str]
    price_cents: Mapped[int | None]
    space: Mapped[str]
    anchor: Mapped[dict[str, list[float]] | None] = mapped_column(JSON)
    place: Mapped[str | None]
    questions: Mapped[list[Question]] = relationship(
        order_by="Question.created_at", cascade="all, delete-orphan"
    )
    photos: Mapped[list[LinePhoto]] = relationship(
        order_by="LinePhoto.created_at",
        cascade="all, delete-orphan",
        back_populates="line",
    )


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: new_id("q"))
    line_id: Mapped[str] = mapped_column(ForeignKey("lines.id"))
    author: Mapped[str]
    text: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now
    )


class LinePhoto(Base):
    __tablename__ = "line_photos"

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: new_id("ph"))
    line_id: Mapped[str] = mapped_column(ForeignKey("lines.id"))
    line: Mapped[Line] = relationship(back_populates="photos")
    jpeg: Mapped[bytes] = mapped_column(deferred=True)
    thumbnail: Mapped[LinePhotoThumbnail | None] = relationship(
        cascade="all, delete-orphan"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now
    )

    @property
    def path(self) -> str:
        return (
            f"/api/projects/{self.line.project_id}"
            f"/lines/{self.line_id}/photos/{self.id}"
        )

    @property
    def url(self) -> str:
        return f"{self.path}.jpg"

    @property
    def thumbnail_url(self) -> str:
        return f"{self.path}/thumbnail.jpg"


class LinePhotoThumbnail(Base):
    __tablename__ = "line_photo_thumbnails"

    photo_id: Mapped[str] = mapped_column(
        ForeignKey("line_photos.id"), primary_key=True
    )
    jpeg: Mapped[bytes]
