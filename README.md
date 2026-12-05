# umd-hackathon

Dry Fit puts a contractor's scope of work on a 3D model of the customer's building, so both sides agree on what the price covers before work starts.

## Run it

```sh
scripts/setup
scripts/dev
```

The web app is at http://localhost:5173 and the API docs are at http://localhost:8000/docs.

`docker compose up --build` runs the same app against Postgres.

## Check it

```sh
scripts/check
scripts/test
scripts/e2e
```
