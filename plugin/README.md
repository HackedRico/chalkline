# Dry Fit plugin for Codex

The `dry-fit` plugin lets a contractor set up a Dry Fit job from Codex in plain words. Codex reads the job description, starts a project for the address, adds one scope line per piece of work, and replies with the contractor link and the customer link.

The plugin has two parts:

- `skills/scope-a-job/SKILL.md` tells the model how to split a description or a pasted quote into scope lines.
- `server/` is a local MCP server in Python. It offers four tools, `start_project`, `add_scope_line`, `list_scope` and `get_links`, and calls the Dry Fit API over HTTP.

## Requirements

- Codex CLI 0.174.0 or later, signed in.
- `uv` on your `PATH`. Codex starts the server with `uv run`, and uv installs Python 3.14 and the server's packages on first start.
- The Dry Fit API and web app running. From the repo root, run `scripts/dev`.

## Install

Run these from the repo root:

```sh
codex plugin marketplace add "$(pwd)/plugin"
codex plugin add dry-fit@dry-fit-local
```

Codex copies the plugin into `~/.codex/plugins/cache/dry-fit-local/dry-fit/0.1.0/` and loads it from there. After you change anything in `plugin/`, run `codex plugin add dry-fit@dry-fit-local` again and start a new Codex session.

## Check the install

```sh
codex plugin list --marketplace dry-fit-local
codex mcp list
```

The first command shows `dry-fit@dry-fit-local` as `installed, enabled`. The second shows a `dry-fit` server that runs `uv run ... python -m dry_fit_mcp`.

## Try it

Start the app with `scripts/dev`, then in another terminal:

```sh
codex exec "Start a job at 7400 Baltimore Ave, College Park for trim repair. Replace two corner boards for \$450 each, patch the rake board for \$300, garage door trim is not included."
```

Codex starts the project, adds four lines, and replies with a $1,200.00 included total and two links:

- `http://localhost:5173/p/<id>?key=<edit key>` for the contractor, to pin each line on the model. This link can change the scope.
- `http://localhost:5173/p/<id>` for the customer. This link can view, ask and agree.

`start_project` returns the edit key. `add_scope_line` and `get_links` need it, and the API answers 403 without it.

In the interactive CLI, run `codex` and type the same request. Codex lists the skill as `dry-fit:scope-a-job`. To call it by name, start the message with `$dry-fit:scope-a-job`.

If the API is not running, every tool answers with a message that says so and names `scripts/dev`.

## Point the plugin at another API

The server reads `DRYFIT_API_URL`, default `http://localhost:8000`, and `DRYFIT_WEB_URL`, default `http://localhost:5173`. Codex does not pass your shell's variables to a plugin's server, so set them in `mcp.json` and reinstall:

```json
"env": {
  "DRYFIT_API_URL": "http://localhost:8001",
  "DRYFIT_WEB_URL": "http://localhost:5174"
}
```

The `env` object goes inside the `dry-fit` entry, beside `cwd`.

## Uninstall

```sh
codex plugin remove dry-fit@dry-fit-local
codex plugin marketplace remove dry-fit-local
```

## Develop

```sh
cd plugin/server
uv run pytest -q
uv run ruff check . && uv run ruff format --check .
```

The tests run every tool against a fake Dry Fit API built on `httpx.MockTransport`, so they need no network and no running API. `scripts/test` and `scripts/check` at the repo root run them too.
