# A better survey of an address is a new building

Every project at an address used to share one Building row, and a lookup that got answers from more sources overwrote that row. Pins and rooms are stored as points in the building's local meters, so the overwrite moved the walls out from under work a contractor had already placed, and changed the model under a scope the customer may have agreed to. A better survey is now saved as a new Building row. Lookups return the row with the fewest unanswered sources, and a project keeps the row it was created with.

## Considered options

- Freeze the building once a project uses it. Every building is created with a project, so the retry would never run.
- Move pins and room centers onto the new outline. A 12 m by 9 m estimate has no sound wall-to-wall match with a real L-shaped outline.

## Consequences

`buildings.address` is no longer unique. A unique index on the address and the count of unanswered sources keeps two concurrent lookups from saving the same survey twice. The schema is created by `create_all`, which does not change an existing table, so a `dev.db` made before this change must be deleted.
