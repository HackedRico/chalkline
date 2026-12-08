# Security policy

## Report a vulnerability

Report a vulnerability privately through [GitHub's private vulnerability reporting](https://github.com/HackedRico/chalkline/security/advisories/new). Do not open a public issue.

Include the steps to reproduce it, what an attacker gains, and the commit you tested. We aim to reply within a week.

## What to know before you self-host

Chalkline was built at a hackathon and has not had an outside security review. Before you run it where real customers use it, read these points.

- The link is the only credential. The contractor's link carries an edit key, and anyone who has that link can change the scope. A leaked link cannot be revoked without starting a new job. See [ADR 0001](docs/adr/0001-the-link-is-the-only-credential.md).
- The API stores only a hash of each edit key. A project id, which is the whole customer link, holds 128 random bits.
- The API refuses an agreement sent with the edit key. The contractor also holds the customer's link, so `agreed_at` shows that someone with that link agreed, not who.
- The browser scales each photo down and saves it again as a JPEG before upload. The API decodes every photo and encodes it again too, so a photo sent straight to the API keeps no location data and no bytes after the image. It serves photos with `X-Content-Type-Options: nosniff`.
- The API caps text lengths, request bodies at 64 KB, photos at 2 MB and questions at 500 a job, and it waits at most 2 s for a turn at Nominatim before it answers 503. It does not limit how often a client calls it, because behind a proxy every request comes from the proxy's address. If the API is reachable from the internet, put it behind a proxy that limits requests per client IP.
- The API serves plain HTTP. Terminate TLS at the proxy, because the contractor's link and the `X-Edit-Key` header carry the edit key.
- The default database is SQLite in the API's working folder. To use Postgres, set `DATABASE_URL` and install a driver yourself, as the [self-host steps in the README](README.md#self-host) show.
