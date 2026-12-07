from sqlalchemy import JSON, ForeignKey, Index, text
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db import Base
from app.shared.ids import new_id


class Building(Base):
    __tablename__ = "buildings"
    __table_args__ = (
        Index(
            "uq_buildings_geocoded_address",
            "address",
            unique=True,
            sqlite_where=text("NOT picked AND NOT superseded"),
            postgresql_where=text("NOT picked AND NOT superseded"),
        ),
    )

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: new_id("b"))
    address: Mapped[str]
    picked: Mapped[bool] = mapped_column(default=False)
    superseded: Mapped[bool] = mapped_column(default=False)
    lat: Mapped[float]
    lon: Mapped[float]
    footprint: Mapped[list[list[float]]] = mapped_column(JSON)
    levels: Mapped[int]
    height_m: Mapped[float]
    roof_shape: Mapped[str]
    year_built: Mapped[int | None]
    living_area_sqft: Mapped[int | None]
    street_direction: Mapped[list[float] | None] = mapped_column(JSON)
    unanswered: Mapped[list[str]] = mapped_column(JSON, default=list)
    sources: Mapped[list[dict[str, str | None]]] = mapped_column(JSON)

    @property
    def aerial_url(self) -> str:
        return f"/api/buildings/{self.id}/aerial.jpg"

    @property
    def is_final(self) -> bool:
        return not self.unanswered


class BuildingAerial(Base):
    __tablename__ = "building_aerials"

    building_id: Mapped[str] = mapped_column(
        ForeignKey("buildings.id"), primary_key=True
    )
    jpeg: Mapped[bytes]
