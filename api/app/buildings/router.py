import dataclasses
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.buildings import service
from app.buildings.models import Building
from app.buildings.schemas import (
    LOOKUP_RESPONSES,
    AddressNotFoundRead,
    BuildingLookup,
    BuildingRead,
    NearRead,
)
from app.shared.db import get_session

router = APIRouter(prefix="/api/buildings", tags=["buildings"])

SessionDep = Annotated[Session, Depends(get_session)]

AERIAL_CACHE = "public, max-age=31536000, immutable"
AERIAL_MAY_CHANGE = "no-cache"


def address_not_found(_: Request, error: Exception) -> JSONResponse:
    if not isinstance(error, service.AddressNotFound):
        raise TypeError(f"Expected AddressNotFound, got {type(error).__name__}.")
    near = None if error.near is None else NearRead(**dataclasses.asdict(error.near))
    body = AddressNotFoundRead(detail=str(error), near=near)
    return JSONResponse(body.model_dump(), status.HTTP_422_UNPROCESSABLE_CONTENT)


def sources_unavailable(_: Request, error: Exception) -> JSONResponse:
    if not isinstance(error, service.SourcesUnavailable):
        raise TypeError(f"Expected SourcesUnavailable, got {type(error).__name__}.")
    return JSONResponse({"detail": str(error)}, status.HTTP_503_SERVICE_UNAVAILABLE)


@router.post("", response_model=BuildingRead, responses=LOOKUP_RESPONSES)
def find_or_create_building(payload: BuildingLookup, session: SessionDep) -> Building:
    picked = (
        None if payload.picked is None else (payload.picked.lon, payload.picked.lat)
    )
    return service.find_or_create(session, payload.address, picked)


@router.get("/{building_id}", response_model=BuildingRead)
def get_building(building_id: str, session: SessionDep) -> Building:
    building = service.get(session, building_id)
    if building is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Building not found.")
    return building


@router.get("/{building_id}/aerial.jpg", response_class=Response)
def get_aerial(building_id: str, session: SessionDep) -> Response:
    jpeg = service.aerial_jpeg(session, building_id)
    building = service.get(session, building_id)
    if jpeg is None or building is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Building not found.")
    cache = AERIAL_CACHE if building.is_final else AERIAL_MAY_CHANGE
    return Response(jpeg, media_type="image/jpeg", headers={"Cache-Control": cache})
