import os

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations

from chalkline_mcp.api import ChalklineApi
from chalkline_mcp.tools import ChalklineTools

DEFAULT_API_URL = "http://localhost:8000"
DEFAULT_WEB_URL = "http://localhost:5173"
API_TIMEOUT_SECONDS = 150.0
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})

INSTRUCTIONS = (
    "Chalkline pins a contractor's scope of work to a 3D model of the customer's building. "
    "Start a project for an address, add one scope line per distinct piece of work, "
    "name the place on the building for each line the contractor located, "
    "then give the contractor and customer links."
)


class InsecureApiUrl(ValueError):
    pass


READ_ONLY = ToolAnnotations(read_only_hint=True, open_world_hint=False)
ADDS_DATA = ToolAnnotations(
    read_only_hint=False, destructive_hint=False, open_world_hint=False
)


def checked_api_url(url: str) -> str:
    parsed = httpx.URL(url)
    if parsed.scheme == "https":
        return url
    if parsed.scheme == "http" and parsed.host in LOCAL_HOSTS:
        return url
    raise InsecureApiUrl(
        f"`CHALKLINE_API_URL` is {url}, but the edit key travels in a request header. "
        "Use an https URL, or http only for localhost."
    )


def build_server(tools: ChalklineTools) -> MCPServer:
    server = MCPServer("chalkline", instructions=INSTRUCTIONS)
    server.add_tool(
        tools.start_project,
        name="start_project",
        title="Start a Chalkline project",
        description=(
            "Create a Chalkline project for a building address and a job title. "
            "Chalkline looks the address up in public data and builds the 3D model. "
            "Returns the project id, the edit key that later changes need, the address Chalkline matched, "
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
        base_url=checked_api_url(os.environ.get("CHALKLINE_API_URL", DEFAULT_API_URL)),
        timeout=API_TIMEOUT_SECONDS,
    )
    tools = ChalklineTools(
        ChalklineApi(http), os.environ.get("CHALKLINE_WEB_URL", DEFAULT_WEB_URL)
    )
    build_server(tools).run()
