import os

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations

from dry_fit_mcp.api import DryFitApi
from dry_fit_mcp.tools import DryFitTools

DEFAULT_API_URL = "http://localhost:8000"
DEFAULT_WEB_URL = "http://localhost:5173"
CENSUS_SECONDS = 15.0
NOMINATIM_WAIT_AND_SEARCH_SECONDS = 1.0 + 10.0
OVERPASS_MIRRORS_SECONDS = 2 * 40.0
MARYLAND_SECONDS = 15.0
SLOWEST_ADDRESS_LOOKUP_SECONDS = (
    CENSUS_SECONDS
    + NOMINATIM_WAIT_AND_SEARCH_SECONDS
    + OVERPASS_MIRRORS_SECONDS
    + MARYLAND_SECONDS
)
API_TIMEOUT_SECONDS = SLOWEST_ADDRESS_LOOKUP_SECONDS + 30.0

INSTRUCTIONS = (
    "Dry Fit pins a contractor's scope of work to a 3D model of the customer's building. "
    "Start a project for an address, add one scope line per distinct piece of work, "
    "name the place on the building for each line the contractor located, "
    "then give the contractor and customer links."
)

READ_ONLY = ToolAnnotations(read_only_hint=True, open_world_hint=False)
ADDS_DATA = ToolAnnotations(
    read_only_hint=False, destructive_hint=False, open_world_hint=False
)


def build_server(tools: DryFitTools) -> MCPServer:
    server = MCPServer("dry-fit", instructions=INSTRUCTIONS)
    server.add_tool(
        tools.start_project,
        name="start_project",
        title="Start a Dry Fit project",
        description=(
            "Create a Dry Fit project for a building address and a job title. "
            "Dry Fit looks the address up in public data and builds the 3D model. "
            "Returns the project id, the edit key that later changes need, the address Dry Fit matched, "
            "and the contractor and customer links."
        ),
        annotations=ADDS_DATA,
    )
    server.add_tool(
        tools.add_scope_line,
        name="add_scope_line",
        title="Add a scope line",
        description=(
            "Add one line of work to a project's scope. Use one call per distinct piece of work. "
            "Pass the `edit_key` from `start_project`. "
            "Give a price in dollars only for `included` lines, and only a price the contractor stated. "
            "Give a `place` only when the contractor said where on the building the work is, "
            "and the line appears pinned there on the 3D model. "
            "Returns the new line and the project's new included total."
        ),
        annotations=ADDS_DATA,
    )
    server.add_tool(
        tools.list_scope,
        name="list_scope",
        title="List a project's scope",
        description=(
            "Show a project's scope lines grouped into included, excluded and done, "
            "with the included total and whether the customer has agreed."
        ),
        annotations=READ_ONLY,
    )
    server.add_tool(
        tools.get_links,
        name="get_links",
        title="Get project links",
        description=(
            "Get the contractor's edit link and the customer's view-only link for a project. "
            "Pass the `edit_key` from `start_project`. "
            "Give both to the contractor when the scope is set."
        ),
        annotations=READ_ONLY,
    )
    return server


def main() -> None:
    http = httpx.Client(
        base_url=os.environ.get("DRYFIT_API_URL", DEFAULT_API_URL),
        timeout=API_TIMEOUT_SECONDS,
    )
    tools = DryFitTools(
        DryFitApi(http), os.environ.get("DRYFIT_WEB_URL", DEFAULT_WEB_URL)
    )
    build_server(tools).run()
