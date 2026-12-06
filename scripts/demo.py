import argparse
import json
from pathlib import Path
from typing import Any

import httpx

SAMPLE_ADDRESS = "7403 Dartmouth Ave, College Park, MD"
DEFAULT_API_URL = "http://localhost:8000"
DEFAULT_WEB_URL = "http://localhost:5173"
EDIT_KEY_HEADER = "X-Edit-Key"
LOOKUP_TIMEOUT_SECONDS = 150.0
EXTERIOR = "exterior"

SAMPLE_JOB = json.loads(
    (Path(__file__).parent.parent / "web/src/projects/sampleJob.json").read_text()
)
LINE_FIELDS = ("title", "reason", "status", "price_cents", "place")

JOB = {
    "title": SAMPLE_JOB["title"],
    "contractor_name": "Harlan & Sons",
    "customer_name": "Sam Rivera",
}

EXTERIOR_LINES = [
    {field: line[field] for field in LINE_FIELDS} for line in SAMPLE_JOB["lines"]
]

KITCHEN = {
    "name": "Kitchen",
    "kind": "kitchen",
    "width_m": 3.6576,
    "depth_m": 3.6576,
    "height_m": 2.4384,
    "level": 0,
    "center": [3.792, -3.633],
}

KITCHEN_LINES = [
    {
        "title": "Replace the laminate counter with quartz",
        "reason": "Both runs, with a cutout for the sink you have now.",
        "status": "included",
        "price_cents": 240000,
        "anchor": {"position": [0.577, 0.91, -1.698], "normal": [0, 1, 0]},
    },
    {
        "title": "Patch the water stained drywall",
        "reason": "The stain is above the fridge. The leak is already fixed.",
        "status": "included",
        "price_cents": 60000,
        "anchor": {"position": [-0.887, 1.966, -1.829], "normal": [0, 0, 1]},
    },
    {
        "title": "New cabinet doors",
        "reason": "Not asked for. Say so if you want them added.",
        "status": "excluded",
        "anchor": {"position": [-0.239, 0.419, -1.229], "normal": [0, 0, 1]},
    },
]

CUSTOMER_QUESTION = "Does this include priming the new wood?"
CONTRACTOR_ANSWER = "Yes. One coat of primer, then two of paint."


def seed(api: httpx.Client) -> tuple[str, str]:
    project = _sent(api.post("/api/projects", json={"address": SAMPLE_ADDRESS, **JOB}))
    project_id, edit_key = project["id"], project["edit_key"]
    as_contractor = {EDIT_KEY_HEADER: edit_key}
    lines = f"/api/projects/{project_id}/lines"

    for line in EXTERIOR_LINES:
        project = _sent(
            api.post(lines, json={"space": EXTERIOR, **line}, headers=as_contractor)
        )
    project = _sent(
        api.post(
            f"/api/projects/{project_id}/rooms", json=KITCHEN, headers=as_contractor
        )
    )
    kitchen_id = project["rooms"][-1]["id"]
    for line in KITCHEN_LINES:
        project = _sent(
            api.post(lines, json={"space": kitchen_id, **line}, headers=as_contractor)
        )

    questions = f"{lines}/{project['lines'][0]['id']}/questions"
    _sent(api.post(questions, json={"text": CUSTOMER_QUESTION}))
    _sent(api.post(questions, json={"text": CONTRACTOR_ANSWER}, headers=as_contractor))
    return project_id, edit_key


def _sent(response: httpx.Response) -> dict[str, Any]:
    if response.is_error:
        raise SystemExit(
            f"{response.request.method} {response.request.url.path} "
            f"answered {response.status_code}: {response.text}"
        )
    return response.json()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Create the sample job with a full scope and print its two links."
    )
    parser.add_argument("--api-url", default=DEFAULT_API_URL)
    parser.add_argument("--web-url", default=DEFAULT_WEB_URL)
    args = parser.parse_args()

    try:
        with httpx.Client(base_url=args.api_url, timeout=LOOKUP_TIMEOUT_SECONDS) as api:
            project_id, edit_key = seed(api)
    except httpx.ConnectError as unreachable:
        raise SystemExit(
            f"No API at {args.api_url}. Start it with `scripts/dev`, then run this again."
        ) from unreachable

    customer_link = f"{args.web_url}/p/{project_id}"
    print(f"Contractor: {customer_link}?key={edit_key}")
    print(f"Customer:   {customer_link}")


if __name__ == "__main__":
    main()
