from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.buildings import service
from app.buildings.models import Building
from app.buildings.schemas import BuildingLookup, BuildingRead
from app.shared.db import get_session

router = APIRouter(prefix="/api/buildings", tags=["buildings"])

SessionDep = Annotated[Session, Depends(get_session)]


@router.post("", response_model=BuildingRead)
def find_or_create_building(payload: BuildingLookup, session: SessionDep) -> Building:
    try:
        return service.find_or_create(session, payload.address)
    except service.AddressNotFound as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error


@router.get("/{building_id}", response_model=BuildingRead)
def get_building(building_id: str, session: SessionDep) -> Building:
    building = service.get(session, building_id)
    if building is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Building not found.")
    return building
