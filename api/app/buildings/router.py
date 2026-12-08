from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.buildings import service
from app.shared.db import get_session
from app.shared.media import JPEG

router = APIRouter(prefix="/api/buildings", tags=["buildings"])

SessionDep = Annotated[Session, Depends(get_session)]

AERIAL_CACHE = "public, max-age=31536000, immutable"
AERIAL_MAY_CHANGE = "no-cache"


@router.get("/{building_id}/aerial.jpg", response_class=Response)
def get_aerial(building_id: str, session: SessionDep) -> Response:
    jpeg = service.aerial_jpeg(session, building_id)
    building = service.get(session, building_id)
    if jpeg is None or building is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Building not found.")
    cache = AERIAL_CACHE if building.is_final else AERIAL_MAY_CHANGE
    return Response(jpeg, media_type=JPEG, headers={"Cache-Control": cache})
