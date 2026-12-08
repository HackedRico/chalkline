from datetime import UTC, datetime
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    FiniteFloat,
    StringConstraints,
    model_validator,
)

from app.buildings.service import BuildingRead, PickedPoint
from app.projects.models import EXTERIOR, INCLUDED, OTHER_ROOM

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
NonBlank = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
MAX_NAME_CHARS = 100
MAX_TITLE_CHARS = 200
MAX_ADDRESS_CHARS = 200
MAX_PROSE_CHARS = 2000
MAX_SPACE_CHARS = 64
MAX_PRICE_CENTS = 1_000_000_000
Name = Annotated[str, Field(max_length=MAX_NAME_CHARS)]
RoomName = Annotated[NonBlank, Field(max_length=MAX_NAME_CHARS)]
Title = Annotated[NonBlank, Field(max_length=MAX_TITLE_CHARS)]
Address = Annotated[NonBlank, Field(max_length=MAX_ADDRESS_CHARS)]
Reason = Annotated[str, Field(max_length=MAX_PROSE_CHARS)]
QuestionText = Annotated[NonBlank, Field(max_length=MAX_PROSE_CHARS)]
Space = Annotated[str, Field(max_length=MAX_SPACE_CHARS)]
PriceCents = Annotated[int, Field(ge=0, le=MAX_PRICE_CENTS)]
Length = Annotated[FiniteFloat, Field(gt=0)]
Offset = Annotated[FiniteFloat, Field(ge=0)]
Vec3 = tuple[FiniteFloat, FiniteFloat, FiniteFloat]
PointXZ = tuple[FiniteFloat, FiniteFloat]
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
    center: Offset
    bottom: Offset
    width: Length
    height: Length


class PlacedFixture(BaseModel):
    name: FixtureName
    side: WallSide
    span: tuple[Offset, Offset]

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
    address: Address
    title: Title
    contractor_name: Name = ""
    customer_name: Name = ""
    picked: PickedPoint | None = None


class RoomCreate(BaseModel):
    name: RoomName
    kind: RoomKind = OTHER_ROOM
    width_m: Length
    depth_m: Length
    height_m: Length
    level: int | None = None
    center: PointXZ | None = None

    @model_validator(mode="after")
    def floor_and_spot_together(self) -> Self:
        if (self.level is None) != (self.center is None):
            raise ValueError(ROOM_PLACE_NEEDS_BOTH)
        return self


class LineCreate(BaseModel):
    title: Title
    reason: Reason = ""
    status: Status = INCLUDED
    price_cents: PriceCents | None = None
    space: Space = EXTERIOR
    anchor: Anchor | None = None
    place: Place | None = None


class LineUpdate(BaseModel):
    title: Title | None = None
    reason: Reason | None = None
    status: Status | None = None
    price_cents: PriceCents | None = None
    space: Space | None = None
    anchor: Anchor | None = None
    place: Place | None = None

    @model_validator(mode="after")
    def required_fields_not_null(self) -> Self:
        for name in NON_NULLABLE_LINE_FIELDS:
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"`{name}` cannot be null, leave it out instead.")
        return self


class QuestionCreate(BaseModel):
    text: QuestionText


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
