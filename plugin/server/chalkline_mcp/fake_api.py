import json
import re
from collections.abc import Callable
from typing import Any

import httpx

from chalkline_mcp.api import ChalklineApi
from chalkline_mcp.tools import ChalklineTools

API_URL = "http://chalkline.test"
WEB_URL = "http://web.test/"
UNMATCHED_ADDRESS = "1 Nowhere Lane"


class FakeChalklineApi:
    def __init__(self) -> None:
        self.projects: dict[str, dict[str, Any]] = {}
        self.edit_keys: dict[str, str] = {}

    def handle(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if request.method == "POST" and path == "/api/projects":
            return self._create_project(json.loads(request.content))
        edit_key = request.headers.get("X-Edit-Key")
        if match := re.fullmatch(r"/api/projects/([^/]+)/lines", path):
            return self._add_line(match[1], edit_key, json.loads(request.content))
        if match := re.fullmatch(r"/api/projects/([^/]+)", path):
            return self._get_project(match[1], edit_key)
        return httpx.Response(404, json={"detail": "Not Found"})

    def _create_project(self, body: dict[str, Any]) -> httpx.Response:
        if body["address"] == UNMATCHED_ADDRESS:
            return httpx.Response(
                422,
                json={
                    "detail": "No source matched that address. Check the street number and city."
                },
            )
        project_id = f"p_{len(self.projects) + 1}"
        self.edit_keys[project_id] = f"k_{project_id}"
        self.projects[project_id] = {
            "id": project_id,
            "title": body["title"],
            "contractor_name": body["contractor_name"],
            "customer_name": body["customer_name"],
            "created_at": "2026-12-05T21:30:00Z",
            "agreed_at": None,
            "building": {
                "id": "b_1",
                "address": f"{body['address'].upper()}, MD, 20740",
                "lat": 38.9809,
                "lon": -76.938,
                "footprint": [[-6.1, -4.0], [6.1, -4.0], [6.1, 4.0], [-6.1, 4.0]],
                "levels": 2,
                "height_m": 6.4,
                "roof_shape": "gable",
                "year_built": None,
                "living_area_sqft": None,
                "sources": [],
            },
            "rooms": [],
            "lines": [],
            "included_total_cents": 0,
        }
        created = {
            **self.projects[project_id],
            "can_edit": True,
            "edit_key": self.edit_keys[project_id],
        }
        return httpx.Response(201, json=created)

    def _shown_to(self, edit_key: str | None, project_id: str) -> dict[str, Any]:
        can_edit = edit_key == self.edit_keys[project_id]
        return {**self.projects[project_id], "can_edit": can_edit}

    def _get_project(self, project_id: str, edit_key: str | None) -> httpx.Response:
        if project_id not in self.projects:
            return httpx.Response(404, json={"detail": "Project not found"})
        return httpx.Response(200, json=self._shown_to(edit_key, project_id))

    def _add_line(
        self, project_id: str, edit_key: str | None, body: dict[str, Any]
    ) -> httpx.Response:
        if project_id not in self.projects:
            return httpx.Response(404, json={"detail": "Project not found"})
        if edit_key != self.edit_keys[project_id]:
            return httpx.Response(
                403, json={"detail": "This link can view the scope but not change it."}
            )
        if body["status"] != "included" and body["price_cents"] is not None:
            return httpx.Response(
                422, json={"detail": "Only included lines have a price."}
            )
        project = self.projects[project_id]
        project["lines"].append(
            {
                **body,
                "id": f"l_{len(project['lines']) + 1}",
                "position": len(project["lines"]) + 1,
                "questions": [],
            }
        )
        project["included_total_cents"] = sum(
            line["price_cents"] or 0
            for line in project["lines"]
            if line["status"] == "included"
        )
        project["agreed_at"] = None
        return httpx.Response(201, json=self._shown_to(edit_key, project_id))


def tools_over(handler: Callable[[httpx.Request], httpx.Response]) -> ChalklineTools:
    http = httpx.Client(base_url=API_URL, transport=httpx.MockTransport(handler))
    return ChalklineTools(ChalklineApi(http), WEB_URL)
