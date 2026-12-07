# Chalkline plugin for Codex

The `chalkline` plugin lets a contractor set up a Chalkline job from Codex in plain words. Codex reads the job description, starts a project for the address, adds one scope line per piece of work, and replies with the contractor link and the customer link. When the contractor says where on the building a piece of work is, such as "the front left corner board", Codex pins that line there, and the pin is on the 3D model as soon as the line is added.

The plugin has two parts:

- `skills/scope-a-job/SKILL.md` tells the model how to split a description or a pasted quote into scope lines, and when to give a line a place on the building.
- `server/` is a local MCP server in Python. It offers four tools, `start_project`, `add_scope_line`, `list_scope` and `get_links`, and calls the Chalkline API over HTTP.

## Requirements

- Codex CLI 0.174.0 or later, signed in.
- `uv` on your `PATH`. Codex starts the server with `uv run`, and uv installs Python 3.14 and the server's packages on first start.
- The Chalkline API and web app running. From the repo root, run `scripts/dev`.

## Install

Run these from the repo root:

```sh
codex plugin marketplace add "$(pwd)/plugin"
codex plugin add chalkline@chalkline-local
```

Codex copies the plugin into `~/.codex/plugins/cache/chalkline-local/chalkline/0.1.0/` and loads it from there. After you change anything in `plugin/`, run `codex plugin add chalkline@chalkline-local` again and start a new Codex session.

## Check the install

```sh
codex plugin list --marketplace chalkline-local
codex mcp list
```

The first command shows `chalkline@chalkline-local` as `installed, enabled`. The second shows a `chalkline` server that runs `uv run ... python -m chalkline_mcp`.

## Try it

Start the app with `scripts/dev`, then in another terminal:

```sh
codex exec "Start a job at 7403 Dartmouth Ave, College Park for trim repair. Replace the front left and back left corner boards for \$450 each, patch the rake board by the driveway for \$300, garage door trim is not included."
```

Codex starts the project, adds four lines, and replies with a $1,200.00 included total and two links:

- `http://localhost:5173/p/<id>#key=<edit key>` for the contractor, to check the pins and pin the remaining lines on the model. This link can change the scope.
- `http://localhost:5173/p/<id>` for the customer. This link can view, ask and agree.

The two corner boards are pinned when you open either link, because the contractor named those corners. The rake board and the garage door trim are not, because "by the driveway" and "garage door" are not places Chalkline knows. Codex says which lines still need a pin.

`add_scope_line` takes an optional `place`: `front_wall`, `back_wall`, `left_wall`, `right_wall`, `front_left_corner`, `front_right_corner`, `back_left_corner`, `back_right_corner`, `roof` or `front_door`. Front is the side with the front door. Left and right are as seen from the street, facing the front.

`start_project` returns the edit key. `add_scope_line` and `get_links` need it, and the API answers 403 without it.

In the interactive CLI, run `codex` and type the same request. Codex lists the skill as `chalkline:scope-a-job`. To call it by name, start the message with `$chalkline:scope-a-job`.

If the API is not running, every tool answers with a message that says so and names `scripts/dev`.

Looking up a new address can take up to two minutes when a public data source is slow, so the plugin waits about two and a half minutes for the API. If the API takes longer than that, the tool says it was slow and what to try next. It does not say the API is down.

## Point the plugin at another API

The server reads `CHALKLINE_API_URL`, default `http://localhost:8000`, and `CHALKLINE_WEB_URL`, default `http://localhost:5173`. Codex does not pass your shell's variables to a plugin's server, so set them in `mcp.json` and reinstall:

```json
"env": {
  "CHALKLINE_API_URL": "http://localhost:8001",
  "CHALKLINE_WEB_URL": "http://localhost:5174"
}
```

The `env` object goes inside the `chalkline` entry, beside `cwd`.

`CHALKLINE_API_URL` must use https unless it points at `localhost`, `127.0.0.1` or `::1`. The edit key travels in a request header, so the server refuses to start with a plain http URL to another machine.

## Uninstall

```sh
codex plugin remove chalkline@chalkline-local
codex plugin marketplace remove chalkline-local
```

## Develop

```sh
cd plugin/server
uv run pytest -q
uv run ruff check . && uv run ruff format --check .
```

The tests in `tests/` need no network and no running API. `test_tools.py` runs every tool against a fake Chalkline API built on `httpx.MockTransport`, including the timeouts and errors that the real API seldom gives. `test_api_contract.py` runs the tools against the real API in `api/` through FastAPI's `TestClient`, with the address lookups replayed from `api/app/buildings/fixtures/`. To make that work, pytest puts `../../api` on the import path, and the dev dependency group lists the packages the API imports. `scripts/test` and `scripts/check` at the repo root run these tests too.
