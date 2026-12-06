from typing import Any, Literal
from urllib.parse import quote

import httpx
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import BaseModel, ValidationError

Status = Literal["included", "excluded", "done"]
Place = Literal[
    "front_wall",
    "back_wall",
    "left_wall",
    "right_wall",
    "front_left_corner",
    "front_right_corner",
    "back_left_corner",
    "back_right_corner",
    "roof",
    "front_door",
]
EDIT_KEY_HEADER = "X-Edit-Key"
EDIT_KEY_ADVICE = (
    "Chalkline did not accept the edit key for this project. "
    "Pass the `edit_key` that `start_project` returned, or copy it from the contractor link after `key=`."
)


class Line(BaseModel):
    id: str
    position: int
    title: str
    reason: str
    status: Status
    price_cents: int | None
    place: Place | None


class Building(BaseModel):
    address: str


class Project(BaseModel):
    id: str
    title: str
    agreed_at: str | None
    building: Building
    lines: list[Line]
    included_total_cents: int
    can_edit: bool


class CreatedProject(Project):
    edit_key: str


class ApiUnreachable(ToolError):
    pass


class ApiTimedOut(ToolError):
    pass


class ProjectNotFound(ToolError):
    pass


class RequestRejected(ToolError):
    pass


class EditKeyRejected(ToolError):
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


class ChalklineApi:
    def __init__(self, http: httpx.Client) -> None:
        self._http = http

    def create_project(
        self, address: str, title: str, contractor_name: str, customer_name: str
    ) -> CreatedProject:
        response = self._send(
            "POST",
            "/api/projects",
            body={
                "address": address,
                "title": title,
                "contractor_name": contractor_name,
                "customer_name": customer_name,
            },
            if_slow=(
                "Looking up a new address in public records can take a couple of minutes, "
                "and the project may still have been created. "
                "Wait a minute, then call `start_project` once more."
            ),
        )
        return _parsed(CreatedProject, response)

    def get_project(self, project_id: str, edit_key: str | None = None) -> Project:
        response = self._send(
            "GET",
            project_path(project_id),
            edit_key=edit_key,
            if_slow="Wait a minute, then try once more.",
        )
        return _parsed(Project, response)

    def add_line(
        self,
        project_id: str,
        edit_key: str,
        title: str,
        status: Status,
        price_cents: int | None,
        reason: str,
        place: Place | None,
    ) -> Project:
        response = self._send(
            "POST",
            f"{project_path(project_id)}/lines",
            body={
                "title": title,
                "reason": reason,
                "status": status,
                "price_cents": price_cents,
                "space": "exterior",
                "anchor": None,
                "place": place,
            },
            edit_key=edit_key,
            if_slow=(
                "The line may still have been added. "
                "Call `list_scope` to check before you add it again."
            ),
        )
        return _parsed(Project, response)

    def _send(
        self,
        method: str,
        path: str,
        *,
        if_slow: str,
        body: dict[str, Any] | None = None,
        edit_key: str | None = None,
    ) -> httpx.Response:
        headers = {} if edit_key is None else {EDIT_KEY_HEADER: edit_key}
        try:
            response = self._http.request(method, path, json=body, headers=headers)
        except httpx.ReadTimeout as exc:
            raise ApiTimedOut(
                f"The Chalkline API at {self._http.base_url} took longer than "
                f"{self._http.timeout.read:g} seconds to answer. {if_slow}"
            ) from exc
        except httpx.TransportError as exc:
            raise ApiUnreachable(
                f"The Chalkline API is not running at {self._http.base_url}. "
                "Start it with `scripts/dev`, or set `CHALKLINE_API_URL` to where it runs."
            ) from exc
        if response.status_code == 404:
            raise ProjectNotFound(
                f"{error_detail(response)}. Check the project id, "
                "or call `start_project` to make a new project."
            )
        if response.status_code == 403:
            raise EditKeyRejected(EDIT_KEY_ADVICE)
        if response.status_code == 422:
            raise RequestRejected(
                f"Chalkline rejected the request: {error_detail(response)}."
            )
        if response.is_error:
            raise UnexpectedResponse(
                f"The Chalkline API answered {response.status_code}: "
                f"{error_detail(response)}. Check the API log and retry."
            )
        return response


def _parsed[P: Project](shape: type[P], response: httpx.Response) -> P:
    try:
        return shape.model_validate_json(response.content)
    except ValidationError as exc:
        raise UnexpectedResponse(
            "The Chalkline API sent a project this plugin cannot read. "
            "Check that `CHALKLINE_API_URL` points at the Chalkline API."
        ) from exc
