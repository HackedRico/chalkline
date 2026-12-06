# Contributing to Chalkline

Thanks for taking the time to improve Chalkline. This page explains how to set up the repo, check a change, and send it.

## Set up

You need [uv](https://docs.astral.sh/uv/) and Node 24. From the repo root:

```sh
scripts/setup
scripts/dev
```

`scripts/setup` installs the API, web and browser test dependencies, copies `.env.example` to `.env`, and turns on a commit hook that runs `scripts/check`.

## Find your way around

[`AGENTS.md`](AGENTS.md) says where each kind of code goes and which names to keep. Read it before you add a file. The short version:

- `api/app/buildings` and `web/src/buildings` look up the building and draw it in 3D.
- `api/app/projects` and `web/src/projects` hold the scope, the questions, the photos and the agreement.
- A feature reaches another only through `service.py` or `index.ts`. `scripts/check` fails an import that breaks this rule.
- [`docs/contract.md`](docs/contract.md) holds the API shapes. Update it in the same change as the code.

## Check a change

```sh
scripts/check
scripts/test
scripts/e2e
```

Run `scripts/e2e` when your change reaches the browser. The tests replay recorded responses from the public data services. If a test needs a response that is not recorded yet, run `scripts/lookup --record "<address>"`.

## Send a change

1. Open an issue first for anything larger than a small fix, so we can agree on the approach.
2. Branch from `main` and keep each pull request to one change.
3. Write commit messages and the pull request title as [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example `fix(projects): keep the total in cents`.
4. Fill in the pull request template, including how you checked the change.

CI runs `scripts/check`, `scripts/test` and `scripts/e2e` on every pull request. We squash-merge, so the pull request title becomes the commit on `main`.

## Report a security problem

Do not open a public issue. Follow [`SECURITY.md`](SECURITY.md).

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE), and that you follow the [code of conduct](CODE_OF_CONDUCT.md).
