from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.buildings.router import address_not_found, sources_unavailable
from app.buildings.router import router as buildings_router
from app.buildings.service import AddressNotFound, SourcesUnavailable
from app.projects.router import MAX_PHOTO_BYTES, PHOTO_TOO_LARGE
from app.projects.router import router as projects_router
from app.shared.body_limit import BodyLimit, LimitBodies
from app.shared.db import Base, engine
from app.shared.media import JPEG

VALUE_ERROR_PREFIX = "Value error, "
NOT_JSON = (
    "The body is not valid JSON. "
    "Check it for a missing quote, comma or bracket, then send it again."
)
MAX_JSON_KILOBYTES = 64
JSON_TOO_LARGE = (
    f"This request is larger than {MAX_JSON_KILOBYTES} KB. "
    "Shorten the text in it, then send it again."
)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    Base.metadata.create_all(engine)
    yield


def invalid_request(_: Request, error: Exception) -> JSONResponse:
    if not isinstance(error, RequestValidationError):
        raise TypeError(f"Expected RequestValidationError, got {type(error).__name__}.")
    first = error.errors()[0]
    detail = (
        NOT_JSON
        if first["type"] == "json_invalid"
        else _sentence(first["msg"], first["loc"][1:])
    )
    return JSONResponse({"detail": detail}, status.HTTP_422_UNPROCESSABLE_CONTENT)


def _sentence(message: str, field: tuple[str | int, ...]) -> str:
    if message.startswith(VALUE_ERROR_PREFIX):
        return message.removeprefix(VALUE_ERROR_PREFIX)
    if not field:
        return f"{message}."
    return f"`{'.'.join(str(part) for part in field)}`: {message}."


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    LimitBodies,
    by_media_type={JPEG: BodyLimit(MAX_PHOTO_BYTES, PHOTO_TOO_LARGE)},
    otherwise=BodyLimit(MAX_JSON_KILOBYTES * 1024, JSON_TOO_LARGE),
)
app.add_exception_handler(RequestValidationError, invalid_request)
app.add_exception_handler(AddressNotFound, address_not_found)
app.add_exception_handler(SourcesUnavailable, sources_unavailable)
app.include_router(buildings_router)
app.include_router(projects_router)
