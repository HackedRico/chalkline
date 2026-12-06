from typing import Any, Literal

from fastapi import status
from pydantic import BaseModel, ConfigDict, model_validator

from app.buildings.geometry import LonLat
from app.shared.text import NonBlank

US_LONGITUDES = (-180.0, -64.0)
US_LATITUDES = (17.0, 72.0)


class PickedPoint(BaseModel):
    lon: float
    lat: float

    @model_validator(mode="after")
    def in_the_united_states(self) -> PickedPoint:
        west, east = US_LONGITUDES
        south, north = US_LATITUDES
        if not (west <= self.lon <= east and south <= self.lat <= north):
            raise ValueError(
                f"Pick a point in the United States, with `lon` from {west:g} to "
                f"{east:g} and `lat` from {south:g} to {north:g}."
            )
        return self

    @property
    def lon_lat(self) -> LonLat:
        return (self.lon, self.lat)


class BuildingLookup(BaseModel):
    address: NonBlank
    picked: PickedPoint | None = None


class NearRead(BaseModel):
    lon: float
    lat: float
    pinpoints: Literal["street", "area"]


class AddressNotFoundRead(BaseModel):
    detail: str
    near: NearRead | None


LOOKUP_RESPONSES: dict[int | str, dict[str, Any]] = {
    status.HTTP_422_UNPROCESSABLE_CONTENT: {"model": AddressNotFoundRead}
}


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
