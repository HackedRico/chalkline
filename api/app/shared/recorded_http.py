import hashlib
import json
from pathlib import Path

import httpx

BINARY_TYPE_PREFIX = "image/"


def request_key(request: httpx.Request) -> str:
    return f"{request.method} {request.url} {request.content.decode()}"


def fixture_path(directory: Path, request: httpx.Request) -> Path:
    digest = hashlib.sha256(request_key(request).encode()).hexdigest()[:16]
    return directory / f"{request.url.host}-{digest}.json"


class RecordingTransport(httpx.BaseTransport):
    def __init__(self, directory: Path) -> None:
        self._directory = directory
        self._network = httpx.HTTPTransport()

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        response = self._network.handle_request(request)
        response.read()
        if response.headers.get("content-type", "").startswith(BINARY_TYPE_PREFIX):
            return response
        record = {
            "request": request_key(request),
            "status": response.status_code,
            "content_type": response.headers.get("content-type", ""),
            "body": response.text,
        }
        self._directory.mkdir(parents=True, exist_ok=True)
        fixture_path(self._directory, request).write_text(
            json.dumps(record, indent=1, ensure_ascii=False) + "\n"
        )
        return response


class ReplayTransport(httpx.BaseTransport):
    def __init__(self, directory: Path) -> None:
        self._records = {
            record["request"]: record
            for record in (
                json.loads(path.read_text()) for path in directory.glob("*.json")
            )
        }

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        record = self._records.get(request_key(request))
        if record is None:
            raise httpx.ConnectError(
                f"No recorded response for {request.url}. "
                "Record one with `scripts/lookup --record`.",
                request=request,
            )
        return httpx.Response(
            record["status"],
            headers={"content-type": record["content_type"]},
            content=record["body"].encode(),
            request=request,
        )
