from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.buildings import service
from app.buildings.models import Building
from app.buildings.schemas import BuildingLookup, BuildingRead
from app.shared.db import get_session

router = APIRouter(prefix="/api/buildings", tags=["buildings"])

SessionDep = Annotated[Session, Depends(get_session)]

AERIAL_CACHE = "public, max-age=31536000, immutable"
AERIAL_MAY_CHANGE = "no-cache"


@router.post("", response_model=BuildingRead)
def find_or_create_building(payload: BuildingLookup, session: SessionDep) -> Building:
    try:
        return service.find_or_create(session, payload.address)
    except service.AddressNotFound as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    except service.SourcesUnavailable as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(error)) from error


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
