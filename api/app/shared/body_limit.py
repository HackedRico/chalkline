from dataclasses import dataclass

from fastapi import HTTPException, status
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Message, Receive, Scope, Send


@dataclass(frozen=True)
class BodyLimit:
    max_bytes: int
    too_large: str


class LimitBodies:
    def __init__(
        self,
        app: ASGIApp,
        by_media_type: dict[str, BodyLimit],
        otherwise: BodyLimit,
    ) -> None:
        self._app = app
        self._by_media_type = by_media_type
        self._otherwise = otherwise

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return
        content_type = Headers(scope=scope).get("content-type", "")
        media_type = content_type.partition(";")[0].strip().lower()
        limit = self._by_media_type.get(media_type, self._otherwise)
        received = 0

        async def receive_within_limit() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit.max_bytes:
                raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, limit.too_large)
            return message

        await self._app(scope, receive_within_limit, send)
