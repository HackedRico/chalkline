# Chalkline

Chalkline puts a contractor's quote on a 3D model of the customer's house, so both people agree on what the price covers before work starts.

![The customer's view of a job: the house in 3D with numbered pins, and the scope list with the price beside it](web/public/sample-job.jpg)

Built at the OpenAI Student Collection x Startup Shell Hackathon at the University of Maryland, December 2026.

## Why

A quote for a repair is usually a page of text, and the contractor and the customer can read the same line two ways. The customer thinks "repair the siding" means the whole wall. The contractor priced one section. They find out after work starts, when the disagreement costs money.

Chalkline pins every line of the quote to a spot on the house. Each line says whether the price covers it, so the customer can see what is in the price, what is not, and where.

## How it works

1. The contractor types the job's address. Chalkline draws the house in 3D from public records.
2. The contractor adds a line for each piece of work and pins it to the house: a wall, a corner, the roof, or a room inside. Each line is in the price, not in the price, or already done.
3. The contractor sends the customer a link. The customer sees the same model, taps a pin to read the line, asks questions, and agrees to the scope.
4. If the contractor changes a line after the customer agreed, the agreement is cleared and the customer is asked again.

Contractors can also add photos to a line, arrange a room's doors and fixtures on a floor plan, and print a copy. A Codex plugin in [`plugin/`](plugin/) sets up a job from a plain-language description.

## Run it locally

You need [uv](https://docs.astral.sh/uv/) and Node 24.

```sh
scripts/setup
scripts/dev
```

Open http://localhost:5173. On the start page, **Fill in a sample address** gives you a house that is known to work. The API docs are at http://localhost:8000/docs.

With the app running, `scripts/demo` creates a full sample job and prints the contractor link and the customer link.

## Self-host

Chalkline ships no container image. Run it behind a reverse proxy such as Caddy or nginx.

1. Build the web app with `(cd web && npm ci && npm run build)`. Serve `web/dist/` from the proxy, and answer any path that is not a file with `index.html`.
2. Start the API with `(cd api && uv run --no-dev fastapi run app/main.py)`. Have the proxy send `/api/` to it on port 8000.
3. Terminate TLS at the proxy and limit requests per client there. The API has no TLS and no rate limiting of its own.

The API keeps its data in SQLite, in `dev.db` in its working folder. To use Postgres, set `DATABASE_URL`, such as `postgresql+psycopg://user:password@host/chalkline`. The API ships no Postgres driver, so add one when you start it: `uv run --no-dev --with "psycopg[binary]" fastapi run app/main.py`. Read [SECURITY.md](SECURITY.md) before real customers use it.

## For developers

| Part | Stack |
|---|---|
| `api/` | Python 3.14, FastAPI, SQLAlchemy. SQLite by default, Postgres through `DATABASE_URL`. |
| `web/` | React 19, TypeScript, three.js through react-three-fiber, Vite. |
| `e2e/` | Playwright browser tests that replay recorded lookups. |
| `plugin/` | A Codex plugin with an MCP server in Python. |

```sh
scripts/check   # import rules, linters and the web type checker. Runs on every commit.
scripts/test    # API, web and plugin tests.
scripts/e2e     # browser tests. Starts both servers itself.
```

- [`docs/contract.md`](docs/contract.md) holds the API shapes and what each web feature exports.
- [`docs/adr/`](docs/adr/) records the decisions that are hard to reverse.
- [`docs/research/`](docs/research/) holds the research on data sources, 3D realism and scope disputes, with sources.
- [`AGENTS.md`](AGENTS.md) holds the rules for where code goes. It is written for coding agents and reads as a guide for people too.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) explains how to send a change.

## Where the model comes from

Chalkline uses only public data whose license allows reuse.

| What | Source | License |
|---|---|---|
| Address match | US Census Geocoder, then OpenStreetMap Nominatim | Public domain, ODbL 1.0 |
| Building outline | OpenStreetMap, then FEMA and ORNL USA Structures | ODbL 1.0, CC BY 4.0 |
| Which side faces the street | OpenStreetMap roads, then US Census TIGERweb | ODbL 1.0, public domain |
| Aerial photo | USGS and USDA NAIP, USGS The National Map | Public domain |
| Floors, year built, living area | Maryland Real Property Assessments | Public domain |

When no source has a value, Chalkline estimates it and says so on the job page under **About this model**.

## Limits

- The lookup works for US addresses. Outside Maryland, the floor count is an estimate and the year built is unknown.
- The model shows where each line is. It is not a survey.
- A room is a rectangle that starts with typical fixtures. The contractor moves them to where they really are.
- The link is the only credential. Anyone with the contractor's link can change the scope. See [ADR 0001](docs/adr/0001-the-link-is-the-only-credential.md).

## License

The code is under the [MIT License](LICENSE).

The recorded responses in `api/app/buildings/fixtures/` include OpenStreetMap data, © OpenStreetMap contributors, available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
