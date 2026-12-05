from sqlalchemy import JSON
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db import Base
from app.shared.ids import new_id


class Building(Base):
    __tablename__ = "buildings"

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: new_id("b"))
    address: Mapped[str] = mapped_column(unique=True)
    lat: Mapped[float]
    lon: Mapped[float]
    footprint: Mapped[list[list[float]]] = mapped_column(JSON)
    levels: Mapped[int]
    height_m: Mapped[float]
    roof_shape: Mapped[str]
    year_built: Mapped[int | None]
    living_area_sqft: Mapped[int | None]
    sources: Mapped[list[dict[str, str | None]]] = mapped_column(JSON)
