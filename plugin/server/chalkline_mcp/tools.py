from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated
from urllib.parse import quote

from mcp.server.mcpserver.exceptions import ToolError
from pydantic import BaseModel, Field

from chalkline_mcp.api import (
    EDIT_KEY_ADVICE,
    ChalklineApi,
    EditKeyRejected,
    Line,
    Place,
    Project,
    Status,
)


class InvalidPrice(ToolError):
    pass


class ScopeLine(BaseModel):
    id: str
    position: int
    title: str
    status: Status
    price: str | None
    reason: str
    place: Place | None


class StartedProject(BaseModel):
    project_id: str
    edit_key: str
    title: str
    matched_address: str
    contractor_link: str
    customer_link: str


class AddedLine(BaseModel):
    line: ScopeLine
    included_total: str


class Scope(BaseModel):
    project_id: str
    title: str
    address: str
    included: list[ScopeLine]
    excluded: list[ScopeLine]
    done: list[ScopeLine]
    included_total: str
    customer_agreed: bool


class ProjectLinks(BaseModel):
    project_id: str
    contractor_link: str
    customer_link: str


def to_cents(dollars: float) -> int:
    cents = (Decimal(str(dollars)) * 100).quantize(Decimal(1), ROUND_HALF_UP)
    return int(cents)


def as_dollars(cents: int) -> str:
    return f"${cents // 100:,}.{cents % 100:02d}"


def scope_line(line: Line) -> ScopeLine:
    return ScopeLine(
        id=line.id,
        position=line.position,
        title=line.title,
        status=line.status,
        price=None if line.price_cents is None else as_dollars(line.price_cents),
        reason=line.reason,
        place=line.place,
    )


def checked_price_cents(status: Status, price_dollars: float | None) -> int | None:
    if price_dollars is None:
        return None
    if status != "included":
        raise InvalidPrice(
            f"A line marked `{status}` has no price. "
            "Drop `price_dollars`, or set `status` to `included`."
        )
    if price_dollars < 0:
        raise InvalidPrice("`price_dollars` must be zero or more.")
    return to_cents(price_dollars)


def lines_with_status(project: Project, status: Status) -> list[ScopeLine]:
    return [scope_line(line) for line in project.lines if line.status == status]


class ChalklineTools:
    def __init__(self, api: ChalklineApi, web_url: str) -> None:
        self._api = api
        self._web_url = web_url.rstrip("/")

    def start_project(
        self,
        address: Annotated[
            str,
            Field(
                description="Street address with city, e.g. '7403 Dartmouth Ave, College Park, MD'."
            ),
        ],
        title: Annotated[
            str, Field(description="Short job title, e.g. 'Trim repair'.")
        ],
        contractor_name: Annotated[
            str,
            Field(description="Contractor or company name, if the contractor gave it."),
        ] = "",
        customer_name: Annotated[
            str, Field(description="Customer name, if the contractor gave it.")
        ] = "",
    ) -> StartedProject:
        project = self._api.create_project(
            address, title, contractor_name, customer_name
        )
        links = self._links(project.id, project.edit_key)
        return StartedProject(
            project_id=project.id,
            edit_key=project.edit_key,
            title=project.title,
            matched_address=project.building.address,
            contractor_link=links.contractor_link,
            customer_link=links.customer_link,
        )

    def add_scope_line(
        self,
        project_id: Annotated[
            str, Field(description="Id returned by `start_project`, e.g. 'p_k2m8xq'.")
        ],
        edit_key: Annotated[
            str,
            Field(
                description="Edit key returned by `start_project`, e.g. 'k_3fJq...'. "
                "It is also the `key` in the contractor link."
            ),
        ],
        title: Annotated[
            str,
            Field(
                description="One distinct piece of work, e.g. 'Replace the front left corner board'."
            ),
        ],
        status: Annotated[
            Status,
            Field(
                description="`included` if the price covers it, `excluded` if it is not part of this job, "
                "`done` if it is already finished."
            ),
        ],
        price_dollars: Annotated[
            float | None,
            Field(
                description="Price in US dollars the contractor stated. Only for `included` lines."
            ),
        ] = None,
        reason: Annotated[
            str,
            Field(
                description="Plain reason the customer will read, e.g. 'Rot along the bottom edge'."
            ),
        ] = "",
        place: Annotated[
            Place | None,
            Field(
                description="The part of the outside of the building the work is on, "
                "only when the contractor said where. Chalkline pins the line there on the 3D model. "
                "Front is the side with the front door. Left and right are as seen from the street, facing the front. "
                "Leave it out when the contractor did not say where, or named a spot that is not on this list."
            ),
        ] = None,
    ) -> AddedLine:
        price_cents = checked_price_cents(status, price_dollars)
        project = self._api.add_line(
            project_id, edit_key, title, status, price_cents, reason, place
        )
        newest = max(project.lines, key=lambda line: line.position)
        return AddedLine(
            line=scope_line(newest),
            included_total=as_dollars(project.included_total_cents),
        )

    def list_scope(
        self,
        project_id: Annotated[
            str, Field(description="Id returned by `start_project`.")
        ],
    ) -> Scope:
        project = self._api.get_project(project_id)
        return Scope(
            project_id=project.id,
            title=project.title,
            address=project.building.address,
            included=lines_with_status(project, "included"),
            excluded=lines_with_status(project, "excluded"),
            done=lines_with_status(project, "done"),
            included_total=as_dollars(project.included_total_cents),
            customer_agreed=project.agreed_at is not None,
        )

    def get_links(
        self,
        project_id: Annotated[
            str, Field(description="Id returned by `start_project`.")
        ],
        edit_key: Annotated[
            str,
            Field(
                description="Edit key returned by `start_project`, e.g. 'k_3fJq...'. "
                "It is also the `key` in the contractor link."
            ),
        ],
    ) -> ProjectLinks:
        project = self._api.get_project(project_id, edit_key)
        if not project.can_edit:
            raise EditKeyRejected(EDIT_KEY_ADVICE)
        return self._links(project.id, edit_key)

    def _links(self, project_id: str, edit_key: str) -> ProjectLinks:
        customer_link = f"{self._web_url}/p/{project_id}"
        return ProjectLinks(
            project_id=project_id,
            contractor_link=f"{customer_link}#key={quote(edit_key, safe='')}",
            customer_link=customer_link,
        )
