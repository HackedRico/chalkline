from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.buildings.router import address_not_found
from app.buildings.router import router as buildings_router
from app.buildings.service import AddressNotFound
from app.projects.router import router as projects_router
from app.shared.db import Base, engine


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    Base.metadata.create_all(engine)
    yield


app = FastAPI(lifespan=lifespan)
app.add_exception_handler(AddressNotFound, address_not_found)
app.include_router(buildings_router)
app.include_router(projects_router)
