from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

Address = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class BuildingLookup(BaseModel):
    address: Address


class SourceRead(BaseModel):
    name: str
    url: str | None
    license: str | None
    used_for: str


class BuildingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    address: str
    lat: float
    lon: float
    footprint: list[tuple[float, float]]
    levels: int
    height_m: float
    roof_shape: Literal["gable", "hip", "flat"]
    year_built: int | None
    living_area_sqft: int | None
    street_direction: tuple[float, float] | None
    aerial_url: str | None
    sources: list[SourceRead]
