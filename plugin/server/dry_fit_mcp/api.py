from typing import Any, Literal
from urllib.parse import quote

import httpx
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import BaseModel, ValidationError

Status = Literal["included", "excluded", "done"]


class Line(BaseModel):
    id: str
    position: int
    title: str
    reason: str
    status: Status
    price_cents: int | None


class Building(BaseModel):
    address: str


class Project(BaseModel):
    id: str
    title: str
    agreed_at: str | None
    building: Building
    lines: list[Line]
    included_total_cents: int


class ApiUnreachable(ToolError):
    pass


class ProjectNotFound(ToolError):
    pass


class RequestRejected(ToolError):
    pass


class UnexpectedResponse(ToolError):
    pass


def error_detail(response: httpx.Response) -> str:
    try:
        detail = response.json().get("detail")
    except ValueError, AttributeError:
        return response.text.strip()[:200] or response.reason_phrase
    if isinstance(detail, list):
        return "; ".join(
            f"{field_name(item)}: {item.get('msg', '')}" for item in detail
        )
    return str(detail).rstrip(".")


def field_name(validation_item: dict[str, Any]) -> str:
    location = [str(part) for part in validation_item.get("loc", []) if part != "body"]
    return ".".join(location) or "request"


def project_path(project_id: str) -> str:
    return f"/api/projects/{quote(project_id, safe='')}"


class DryFitApi:
    def __init__(self, http: httpx.Client) -> None:
        self._http = http

    def create_project(
        self, address: str, title: str, contractor_name: str, customer_name: str
    ) -> Project:
        return self._send(
            "POST",
            "/api/projects",
            {
                "address": address,
                "title": title,
                "contractor_name": contractor_name,
                "customer_name": customer_name,
            },
        )

    def get_project(self, project_id: str) -> Project:
        return self._send("GET", project_path(project_id))

    def add_line(
        self,
        project_id: str,
        title: str,
        status: Status,
        price_cents: int | None,
        reason: str,
    ) -> Project:
        return self._send(
            "POST",
            f"{project_path(project_id)}/lines",
            {
                "title": title,
                "reason": reason,
                "status": status,
                "price_cents": price_cents,
                "space": "exterior",
                "anchor": None,
            },
        )

    def _send(
        self, method: str, path: str, body: dict[str, Any] | None = None
    ) -> Project:
        try:
            response = self._http.request(method, path, json=body)
        except httpx.TransportError as exc:
            raise ApiUnreachable(
                f"The Dry Fit API is not running at {self._http.base_url}. "
                "Start it with `scripts/dev`, or set `DRYFIT_API_URL` to where it runs."
            ) from exc
        if response.status_code == 404:
            raise ProjectNotFound(
                f"{error_detail(response)}. Check the project id, "
                "or call `start_project` to make a new project."
            )
        if response.status_code == 422:
            raise RequestRejected(
                f"Dry Fit rejected the request: {error_detail(response)}."
            )
        if response.is_error:
            raise UnexpectedResponse(
                f"The Dry Fit API answered {response.status_code}: "
                f"{error_detail(response)}. Check the API log and retry."
            )
        try:
            return Project.model_validate_json(response.content)
        except ValidationError as exc:
            raise UnexpectedResponse(
                "The Dry Fit API sent a project this plugin cannot read. "
                "Check that `DRYFIT_API_URL` points at the Dry Fit API."
            ) from exc
