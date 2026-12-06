import dataclasses
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.buildings import service
from app.buildings.models import Building
from app.buildings.schemas import (
    AddressNotFoundRead,
    BuildingLookup,
    BuildingRead,
    Latitude,
    Longitude,
    NearRead,
)
from app.shared.db import get_session

router = APIRouter(prefix="/api/buildings", tags=["buildings"])

SessionDep = Annotated[Session, Depends(get_session)]

AERIAL_CACHE = "public, max-age=31536000, immutable"
AERIAL_MAY_CHANGE = "no-cache"
PICKER_AERIAL_CACHE = "public, max-age=86400"
WIDEST_PICKER_AERIAL_DEGREES = 0.05
NOT_FOUND_RESPONSES = {
    status.HTTP_422_UNPROCESSABLE_CONTENT: {"model": AddressNotFoundRead}
}


def address_not_found(_: Request, error: Exception) -> JSONResponse:
    if not isinstance(error, service.AddressNotFound):
        raise TypeError(f"Expected AddressNotFound, got {type(error).__name__}.")
    near = None if error.near is None else NearRead(**dataclasses.asdict(error.near))
    body = AddressNotFoundRead(detail=str(error), near=near)
    return JSONResponse(body.model_dump(), status.HTTP_422_UNPROCESSABLE_CONTENT)


@router.post("", response_model=BuildingRead, responses=NOT_FOUND_RESPONSES)
def find_or_create_building(payload: BuildingLookup, session: SessionDep) -> Building:
    picked = (
        None if payload.picked is None else (payload.picked.lon, payload.picked.lat)
    )
    try:
        return service.find_or_create(session, payload.address, picked)
    except service.SourcesUnavailable as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(error)) from error


@router.get("/aerial.jpg", response_class=Response)
def get_aerial_around(
    west: Annotated[Longitude, Query()],
    south: Annotated[Latitude, Query()],
    east: Annotated[Longitude, Query()],
    north: Annotated[Latitude, Query()],
) -> Response:
    spans = (east - west, north - south)
    if not all(0 < span <= WIDEST_PICKER_AERIAL_DEGREES for span in spans):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Give `west` below `east` and `south` below `north`, at most "
            f"{WIDEST_PICKER_AERIAL_DEGREES} degrees apart.",
        )
    try:
        jpeg = service.aerial_around((west, south), (east, north))
    except service.SourcesUnavailable as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(error)) from error
    return Response(
        jpeg, media_type="image/jpeg", headers={"Cache-Control": PICKER_AERIAL_CACHE}
    )


@router.get("/{building_id}", response_model=BuildingRead)
def get_building(building_id: str, session: SessionDep) -> Building:
    building = service.get(session, building_id)
    if building is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Building not found.")
    return building


@router.get("/{building_id}/aerial.jpg", response_class=Response)
def get_aerial(building_id: str, session: SessionDep) -> Response:
    try:
        jpeg = service.aerial_jpeg(session, building_id)
    except service.SourcesUnavailable as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(error)) from error
    building = service.get(session, building_id)
    if jpeg is None or building is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Building not found.")
    cache = AERIAL_CACHE if building.is_final else AERIAL_MAY_CHANGE
    return Response(jpeg, media_type="image/jpeg", headers={"Cache-Control": cache})
