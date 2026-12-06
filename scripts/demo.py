import argparse
from typing import Any

import httpx

SAMPLE_ADDRESS = "7403 Dartmouth Ave, College Park, MD"
DEFAULT_API_URL = "http://localhost:8000"
DEFAULT_WEB_URL = "http://localhost:5173"
EDIT_KEY_HEADER = "X-Edit-Key"
LOOKUP_TIMEOUT_SECONDS = 150.0
EXTERIOR = "exterior"

JOB = {
    "title": "Kitchen and exterior repair",
    "contractor_name": "Harlan & Sons",
    "customer_name": "Sam Rivera",
}

EXTERIOR_LINES = [
    {
        "title": "Replace the rotted corner board",
        "reason": "The bottom two feet are soft and the paint is peeling.",
        "status": "included",
        "price_cents": 45000,
        "place": "front_left_corner",
    },
    {
        "title": "Patch the siding on the front wall",
        "reason": "A short splice fixes the hole. The rest of the wall is sound.",
        "status": "included",
        "price_cents": 30000,
        "place": "front_wall",
    },
    {
        "title": "Repaint the front door",
        "reason": "Two coats, in the same red.",
        "status": "included",
        "price_cents": 18000,
        "place": "front_door",
    },
    {
        "title": "Repaint the whole right wall",
        "reason": "It was in the first quote. Taken out to lower the price.",
        "status": "excluded",
        "place": "right_wall",
    },
    {
        "title": "Lifted shingles on the roof",
        "reason": "A roofer should look at these. This job does not touch the roof.",
        "status": "excluded",
        "place": "roof",
    },
    {
        "title": "Corner board on the front right corner",
        "reason": "Replaced last spring. Nothing is owed for it.",
        "status": "done",
        "place": "front_right_corner",
    },
]

KITCHEN = {
    "name": "Kitchen",
    "kind": "kitchen",
    "width_m": 3.66,
    "depth_m": 3.66,
    "height_m": 2.44,
}

KITCHEN_LINES = [
    {
        "title": "Replace the laminate counter with quartz",
        "reason": "Both runs, with a cutout for the sink you have now.",
        "status": "included",
        "price_cents": 240000,
        "anchor": {"position": [0.42, 0.91, -1.5], "normal": [0, 1, 0]},
    },
    {
        "title": "Patch the water stained drywall",
        "reason": "The stain is beside the window. The leak is already fixed.",
        "status": "included",
        "price_cents": 60000,
        "anchor": {"position": [-1.83, 1.6, -1.1], "normal": [1, 0, 0]},
    },
    {
        "title": "New cabinet doors",
        "reason": "Not asked for. Say so if you want them added.",
        "status": "excluded",
        "anchor": {"position": [-0.9, 1.75, -1.47], "normal": [0, 0, 1]},
    },
]

CUSTOMER_QUESTION = "Does this include priming the new wood?"
CONTRACTOR_ANSWER = "Yes. One coat of primer, then two of paint."


def seed(api: httpx.Client, address: str) -> tuple[str, str]:
    project = _sent(api.post("/api/projects", json={"address": address, **JOB}))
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
        description="Create a sample job with a full scope and print its two links."
    )
    parser.add_argument("--address", default=SAMPLE_ADDRESS)
    parser.add_argument("--api-url", default=DEFAULT_API_URL)
    parser.add_argument("--web-url", default=DEFAULT_WEB_URL)
    args = parser.parse_args()

    try:
        with httpx.Client(base_url=args.api_url, timeout=LOOKUP_TIMEOUT_SECONDS) as api:
            project_id, edit_key = seed(api, args.address)
    except httpx.ConnectError as unreachable:
        raise SystemExit(
            f"No API at {args.api_url}. Start it with `scripts/dev`, then run this again."
        ) from unreachable

    customer_link = f"{args.web_url}/p/{project_id}"
    print(f"Contractor: {customer_link}?key={edit_key}")
    print(f"Customer:   {customer_link}")


if __name__ == "__main__":
    main()
