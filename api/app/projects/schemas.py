from datetime import UTC, datetime
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    NonNegativeFloat,
    NonNegativeInt,
    PositiveFloat,
    model_validator,
)

from app.buildings.service import BuildingRead, PickedPoint
from app.projects.models import EXTERIOR, INCLUDED, OTHER_ROOM
from app.shared.text import NonBlank

Status = Literal["included", "excluded", "done"]
Author = Literal["customer", "contractor"]
Place = Literal[
    "front_wall",
    "back_wall",
    "left_wall",
    "right_wall",
    "front_left_corner",
    "front_right_corner",
    "back_left_corner",
    "back_right_corner",
    "roof",
    "front_door",
]
RoomKind = Literal["kitchen", "bathroom", "bedroom", "living_room", "other"]
WallSide = Literal["north", "east", "south", "west"]
OpeningKind = Literal["door", "window"]
FixtureName = Literal[
    "tub",
    "toilet",
    "vanity",
    "fridge",
    "counter",
    "sink",
    "range",
    "dishwasher",
    "upper_cabinets",
    "bed",
    "closet",
    "sofa",
    "media_console",
]
Vec3 = tuple[float, float, float]
PointXZ = tuple[float, float]
NON_NULLABLE_LINE_FIELDS = ("title", "reason", "status", "space")
ROOM_PLACE_NEEDS_BOTH = (
    "A room's place in the house is a floor and a spot, "
    "send `level` and `center` together or leave both out."
)
SPAN_RUNS_FORWARD = (
    "A fixture's `span` is its start and end along the wall, start first."
)


def as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


UtcDateTime = Annotated[datetime, AfterValidator(as_utc)]


class Anchor(BaseModel):
    position: Vec3
    normal: Vec3


MAX_OPENINGS_PER_ROOM = 24
MAX_FIXTURES_PER_ROOM = 40


class Opening(BaseModel):
    side: WallSide
    kind: OpeningKind
    center: NonNegativeFloat
    bottom: NonNegativeFloat
    width: PositiveFloat
    height: PositiveFloat


class PlacedFixture(BaseModel):
    name: FixtureName
    side: WallSide
    span: tuple[NonNegativeFloat, NonNegativeFloat]

    @model_validator(mode="after")
    def span_runs_forward(self) -> Self:
        if self.span[0] >= self.span[1]:
            raise ValueError(SPAN_RUNS_FORWARD)
        return self


class RoomLayout(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    openings: list[Opening] = Field(max_length=MAX_OPENINGS_PER_ROOM)
    fixtures: list[PlacedFixture] = Field(max_length=MAX_FIXTURES_PER_ROOM)


class ProjectCreate(BaseModel):
    address: NonBlank
    title: NonBlank
    contractor_name: str = ""
    customer_name: str = ""
    picked: PickedPoint | None = None


class RoomCreate(BaseModel):
    name: NonBlank
    kind: RoomKind = OTHER_ROOM
    width_m: PositiveFloat
    depth_m: PositiveFloat
    height_m: PositiveFloat
    level: int | None = None
    center: PointXZ | None = None

    @model_validator(mode="after")
    def floor_and_spot_together(self) -> Self:
        if (self.level is None) != (self.center is None):
            raise ValueError(ROOM_PLACE_NEEDS_BOTH)
        return self


class LineCreate(BaseModel):
    title: NonBlank
    reason: str = ""
    status: Status = INCLUDED
    price_cents: NonNegativeInt | None = None
    space: str = EXTERIOR
    anchor: Anchor | None = None
    place: Place | None = None


class LineUpdate(BaseModel):
    title: NonBlank | None = None
    reason: str | None = None
    status: Status | None = None
    price_cents: NonNegativeInt | None = None
    space: str | None = None
    anchor: Anchor | None = None
    place: Place | None = None

    @model_validator(mode="after")
    def required_fields_not_null(self) -> Self:
        for name in NON_NULLABLE_LINE_FIELDS:
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"`{name}` cannot be null, leave it out instead.")
        return self


class QuestionCreate(BaseModel):
    text: NonBlank


class AgreementCreate(BaseModel):
    revision: int


class QuestionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    author: Author
    text: str
    created_at: UtcDateTime


class PhotoRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    url: str
    thumbnail_url: str


class RoomRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    kind: RoomKind
    width_m: float
    depth_m: float
    height_m: float
    level: int | None
    center: PointXZ | None
    layout: RoomLayout | None


class LineRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    position: int
    title: str
    reason: str
    status: Status
    price_cents: int | None
    space: str
    anchor: Anchor | None
    place: Place | None
    questions: list[QuestionRead]
    photos: list[PhotoRead]


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    contractor_name: str
    customer_name: str
    created_at: UtcDateTime
    agreed_at: UtcDateTime | None
    revision: int
    building: BuildingRead
    rooms: list[RoomRead]
    lines: list[LineRead]
    included_total_cents: int
    can_edit: bool = False


class ProjectCreated(ProjectRead):
    edit_key: str
