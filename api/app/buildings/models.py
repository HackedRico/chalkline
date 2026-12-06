from sqlalchemy import JSON, ForeignKey, Index, func
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db import Base
from app.shared.ids import new_id


class Building(Base):
    __tablename__ = "buildings"

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: new_id("b"))
    address: Mapped[str]
    lat: Mapped[float]
    lon: Mapped[float]
    footprint: Mapped[list[list[float]]] = mapped_column(JSON)
    levels: Mapped[int]
    height_m: Mapped[float]
    roof_shape: Mapped[str]
    year_built: Mapped[int | None]
    living_area_sqft: Mapped[int | None]
    street_direction: Mapped[list[float] | None] = mapped_column(JSON)
    has_aerial: Mapped[bool] = mapped_column(default=False)
    unanswered: Mapped[list[str]] = mapped_column(JSON, default=list)
    sources: Mapped[list[dict[str, str | None]]] = mapped_column(JSON)

    @property
    def aerial_url(self) -> str:
        return f"/api/buildings/{self.id}/aerial.jpg"

    @property
    def is_final(self) -> bool:
        return not self.unanswered


Index(
    "one_survey_per_address_and_unanswered_count",
    Building.address,
    func.json_array_length(Building.unanswered),
    unique=True,
)


class BuildingAerial(Base):
    __tablename__ = "building_aerials"

    building_id: Mapped[str] = mapped_column(
        ForeignKey("buildings.id"), primary_key=True
    )
    jpeg: Mapped[bytes]
