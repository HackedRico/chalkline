# Chalkline

Chalkline puts a contractor's scope of work on a 3D model of the customer's building, so both sides agree on what the price covers before work starts.

![The customer's view of a job: the house in 3D with numbered pins, and the scope list with the price beside it](web/public/sample-job.jpg)

## The problem

A quote for a remodel or a repair is a page of text, and the contractor and the customer often read it differently. The customer assumes the price includes the whole wall. The contractor priced one section of it. Nobody finds out until the work is under way, and by then the disagreement costs money.

California's contractor board opened 20,092 complaints in 2025 and says most of them allege incomplete or defective work. No regulator counts how many of those are fights over scope. What the board and the FTC do tell homeowners is to put the scope and every change in writing, and Maryland law requires a signed written description of the work. [docs/research/scope-and-trust.md](docs/research/scope-and-trust.md) has the sources and says which figures were read on the source page.

Chalkline makes the written scope something both people can point at. Every line of the quote sits on a spot on the building, and every line says whether the price covers it.

## How it works

The contractor types the address of the job. Chalkline looks the building up in public records and draws it in 3D. The contractor adds one line for each piece of work and marks it one of three ways:

- In the price. The line has a price, and the total is the sum of these lines.
- Not in the price. The line is on the page so the customer can see it was left out on purpose.
- Already done. The work was finished earlier and nothing is owed for it.

Each line gets a pin on the model. The contractor clicks the spot, or names it: the front wall, the back left corner, the roof, the front door. Naming a place needs no mouse, so it works from a keyboard and from Codex.

A room inside the building is added by its kind and size. A kitchen is drawn with cabinets, a counter, a sink, a range and a fridge, a bathroom with a tub, a toilet and a vanity. Lines pin to a room and to its fixtures the same way. The fixtures are a sketch of where such things usually go, and the page says so.

No public record shows the inside of a house, and the people standing in it have a camera. The contractor adds photos from the walk through to a line: the rot, the stain, the cracked tile. The customer sees them on that line, next to the pin that shows where the work is.

The contractor sends the customer a link. The customer sees the same model and the same list, taps a pin to read the line and its reason, asks a question on any line, and agrees to the work and the price when it all makes sense. The page works on a phone, with the model fixed at the top and the list under it.

If the contractor changes any line after the customer agreed, the agreement is cleared and the customer is asked again. If the scope changes while the customer is reading it, the agreement is refused and the page shows the new scope first.

## The Codex plugin

A contractor can set up a job from Codex in plain words. The plugin in [plugin/](plugin/) has an MCP server and a skill named `scope-a-job`.

```sh
codex exec "Start a job at 7403 Dartmouth Ave, College Park, MD for trim and porch repair. Replace the rotted corner trim for \$450, patch the siding under the window for \$300, repainting the whole side wall is not included, and the far corner trim was already replaced last spring."
```

Codex reads the description, splits it into lines, gives each line its status, its price and the place the contractor named, and replies with the total and two links. "The front left corner" in the sentence becomes a pin on the front left corner of the model. The skill tells the model to ask when a status is unclear and never to invent a price, a line or a reason. An open project page picks the new lines up within a few seconds, so the scope appears on the model while Codex works.

[plugin/README.md](plugin/README.md) has the install steps.

## Where the model comes from

| What | Source | License |
|---|---|---|
| Address match | US Census Geocoder | Public domain |
| Building outline | OpenStreetMap | ODbL 1.0 |
| Building outline, measured height and use where OpenStreetMap has none | FEMA and ORNL USA Structures | CC BY 4.0 |
| Which side faces the street | OpenStreetMap roads | ODbL 1.0 |
| Which side faces the street where OpenStreetMap has no road | US Census TIGERweb roads | Public domain |
| Aerial photo of the lot, shown from above | USGS and USDA NAIP orthoimagery | Public domain |
| Photo for picking the building when the address is not found | USGS The National Map, Imagery Only basemap | Public domain |
| Floors, year built and living area | Maryland Real Property Assessments | Public domain |
| Floors of a house outside Maryland | USACE National Structure Inventory | Public domain |

When no source gives a value, Chalkline estimates it and says so. A missing height becomes 3.2 m per floor, a missing floor count comes from the measured height when there is one, and a missing outline becomes a plain rectangle. "About this model" on every project page lists each source, its license and what it was used for, with every estimate named.

The model shows where each line is. It is not a survey, and the printed copy says so.

Chalkline does not take data from Zillow, Redfin or Realtor.com, because their terms forbid reuse. The viewer has a path for Google's photorealistic 3D tiles behind a Maps key. It is off by default and has not been tested, and Google's terms do not allow caching the tiles.

## What keeps it honest

- The contractor's link holds a secret edit key. The customer's link has no key, so it can view, ask and agree, and it cannot change the scope. The API refuses a change without the key and stores only a hash of it.
- Whether a question came from the contractor or the customer is decided by the key, so neither can post as the other.
- The browser scales a photo down and saves it again as a JPEG before it is sent, which drops the location and the device details a phone writes into a photo, so they never reach Chalkline.
- Adding or removing a photo is a change to the scope. It clears the agreement, the same as changing a line.
- The agree dialog repeats every line under its status before the customer confirms, warns about a question that has no answer yet, and says that agreeing is not a payment.
- An agreement names the version of the scope the customer was reading. The API refuses it if the scope has changed since, so nobody agrees to a line they did not see.
- Status never depends on color alone. A line in the price has a solid blue badge, a line that is not in the price has a dashed outline, and a finished line has a solid dark badge. The same badges mark the pins on the model.
- Dialogs keep keyboard focus inside them and close with Escape, and "Print a copy" gives a plain page with every line, its place, its questions and its photos.

## Run it

You need [uv](https://docs.astral.sh/uv/) and Node 24.

```sh
scripts/setup
scripts/dev
```

The web app is at http://localhost:5173 and the API docs are at http://localhost:8000/docs. On the start page, "Fill in a sample address" gives you a house that is known to work.

With the app running, `scripts/demo` creates a sample job with a full scope, a furnished kitchen and an answered question, and prints the contractor's link and the customer's link.
`scripts/sample-shot` creates that job again and saves its customer view as `web/public/sample-job.jpg`, the picture at the top of this README. Run it when the job page changes enough that the picture no longer matches.

`docker compose up --build` runs the same app against Postgres. That path has not been run since the first scaffold.

## Check it

```sh
scripts/check
scripts/test
scripts/e2e
```

`scripts/check` runs the import rules, the linters and the type checker, and it runs on every commit. `scripts/test` runs the API, web and plugin tests. `scripts/e2e` drives a browser through the whole flow: an address becomes a model, a line is pinned to it, and the customer agrees. The browser test replays recorded lookups, so it does not depend on the public data services being up.

## Where things are

- `api/` is the FastAPI service and `web/` is the React app. Each has a `buildings` feature for the address lookup and the 3D viewer, and a `projects` feature for the scope, the questions and the agreement.
- `plugin/` is the Codex plugin.
- [docs/contract.md](docs/contract.md) has the API shapes and what the viewer exports.
- [docs/research/](docs/research/) has the research on data sources, 3D realism and scope disputes.
- [CLAUDE.md](CLAUDE.md) has the rules for where new code goes.

## Limits

- The lookup is built for US addresses. Outside Maryland a house takes its floor count from the National Structure Inventory, which reads it from the county parcel record and estimates it where that record has none. The year built and living area are unknown there, because no free source gives them for the whole country. An apartment block, a shop, a house the inventory has no parcel record for, or any lookup while the inventory is down gets an estimated floor count, from the building's measured height where USA Structures has one.
- When neither the Census geocoder nor OpenStreetMap knows the street number, as on a street too new for both, Chalkline shows the USGS aerial photo around the street or town they did find. The contractor clicks the building and the model is built from that spot under the typed address, with the pick named in "About this model". Each pick makes its own model, so two jobs at the same unknown address never change each other's building. The photo can be older than the house, so a new house may show as a bare lot. An address with no street number, or with no street, town or ZIP that either service knows, is still turned away.
- A public data service that is down does not fail the lookup. Chalkline builds the model from the services that answered and asks the others again the next time the same address is looked up. The model can change then, and a pin placed on the earlier model stays where it was put. A model built from a building the contractor picked is not looked up again, so it keeps what the services gave at the time.
- A link is the only credential. Anyone who has the contractor's link can change the scope, and anyone who has the customer's link can see the photos and agree.
- A room starts as a sketch from its size and kind. No public source has a floor plan, so it opens with typical fixtures in typical places. The contractor drags its doors, windows and fixtures to where they really are on a flat plan of the room seen from above, not in the 3D view. The 3D view then draws the room from that layout, for the customer too. The plan needs a screen wider than a phone. A room is still a rectangle, and the contractor cannot change the size of a fixture.
- The front faces south when no road service answered or no road lies within 120 m of the building, and the top view has no photo while the USGS server does not answer. The photo is asked for again each time the model is opened.
- A line holds 20 photos. A photo is kept at 1600 pixels on its long side at most. The thumbnails and the printed copy load a copy 320 pixels on its long side, so a printed photo comes out at about 150 dots per inch.
