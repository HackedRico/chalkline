# The schema comes from the models, with no migrations

The API builds its tables with `Base.metadata.create_all` at startup and has no migration tool. Local runs and tests use SQLite, and Postgres works through `DATABASE_URL`. During the hackathon the models change every few hours, and a fresh database is cheap, so a migration history would cost more than it saves. `create_all` adds missing tables but never changes an existing one. A changed column means deleting `dev.db` locally, and any database that holds real jobs needs a migration tool such as Alembic before its schema changes again.
