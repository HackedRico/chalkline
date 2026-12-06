# Chalkline

Chalkline puts a contractor's scope of work on a 3D model of the customer's building, so both sides agree on what the price covers before work starts. The API is FastAPI in `api/`, the web app is React and three.js in `web/`, the browser tests are Playwright in `e2e/`, and `plugin/` is a Codex plugin with an MCP server.

## Commands

- `scripts/setup`: install everything and turn on the commit hook. Run it once after cloning.
- `scripts/dev`: start the API on port 8000 and the web app on port 5173.
- `scripts/check`: import rules, lint and format for the API, `scripts/` and the plugin server, web lint and types. It runs on every commit and in CI.
- `scripts/test`: API, web and plugin tests.
- `scripts/e2e`: browser tests. It starts both servers itself on ports 8010 and 5183.
- `scripts/demo`: create a sample job on the running app and print its two links.
- `scripts/sample-shot`: reshoot `web/public/sample-job.jpg` from a new sample job on the running app.
- `scripts/lookup "<address>"`: print the Building the live services give for an address. `--record` saves their text responses as fixtures the tests replay.

Run `scripts/check` and `scripts/test` before you call a change done. Run `scripts/e2e` too when the change reaches the browser.

## Where things go

- A feature has one name, used for `api/app/<feature>/`, `web/src/<feature>/` and `e2e/<feature>.spec.ts`. To add a feature, copy `projects` on each side, then add its router to `api/app/main.py` and its page as a route in `web/src/App.tsx`.
- Keep the file names `projects` uses. API: `router.py`, `schemas.py`, `models.py`, `service.py`, `test_router.py`, `test_service.py`. Web: `api.ts`, `schemas.ts`, `<Feature>Page.tsx`, `<Feature>Page.test.tsx`, `index.ts`.
- A feature reaches another feature only through its `service.py` on the API and its `index.ts` on the web. Code that two features need moves to `shared/`, and `shared/` imports no feature. `scripts/check` fails an import that breaks this and names the fix.
- A test sits beside the file it tests. A flow that crosses features goes in `api/tests/`. A test that drives the browser goes in `e2e/`, and nothing else does. A browser flow that crosses features goes in the spec of the feature it starts in.
- A command you run twice becomes a script in `scripts/`. Plans, specs and throwaway output go in `.scratch/`, which git ignores. A decision that is hard to reverse gets an ADR in `docs/adr/`.

`projects` is the reference feature. `docs/contract.md` holds the API shapes and what each feature's `index.ts` exports. Change it in the same commit as the code it describes.

## Conventions

- The tests replay recorded HTTP responses from `api/app/buildings/fixtures/`, so they never call the public data services. A test that needs a new response gets it from `scripts/lookup --record`.
- Every 422 body is `{"detail": "..."}` with a sentence that names the fix. Money is integer cents, lengths are metres, and the UI shows feet.
- The UI calls a Project a job. Use "job" in copy and "project" in code.
- Commit messages follow Conventional Commits: `<type>(<scope>): <description>`, lowercase and present tense, with the feature as the scope.
