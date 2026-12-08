# Chalkline contract

The API, the web app and the Codex plugin are built separately against this file. Follow the names and shapes here exactly. If a shape here cannot work, stop and report it. Do not change it on your own.

## Product in one paragraph

A contractor types an address. Chalkline finds the building in public data and shows it as a 3D model. The contractor adds scope lines, such as "replace the corner trim", marks each one as in the price, not in the price or already done, and pins each one to a spot on the model, by clicking the spot or by naming a place such as the front left corner. The customer opens the same project, sees every line on the model with its reason and price, asks questions on a line, and agrees to the scope. Changing the scope after an agreement clears the agreement. Rooms inside the building are drawn from their real dimensions and their kind, so a kitchen shows cabinets, a counter, a sink, a range and a fridge. Lines pin to a room and its fixtures the same way. The contractor adds photos from the walk through to a line, and the customer sees them on that line.

## Features and folders

| Feature | API folder | Web folder | Owns |
|---|---|---|---|
| `buildings` | `api/app/buildings/` | `web/src/buildings/` | Address lookup, building geometry, the 3D viewer |
| `projects` | `api/app/projects/` | `web/src/projects/` | Projects, rooms, scope lines, line photos, questions, agreement, all pages |

`projects` reaches `buildings` only through `app.buildings.service` on the API and `buildings/index.ts` on the web. `AGENTS.md` has the layout rules and `scripts/check` enforces them.

The Codex plugin lives in `plugin/` at the repo root and talks to the API over HTTP.

## Coordinates

All geometry is in meters. Y is up. For a building, the origin is the footprint centroid at ground level, X points east and Z points south. For a room, the origin is the center of the floor, X runs along the width and Z along the depth. A room with a place in the house has its width along the building's front wall: +X is the right of the house as a person standing in the street sees it and +Z is toward the street, so the room's south wall faces the front, north the back, west the left and east the right.

## API

JSON in and out. Field names are snake_case. Ids are strings. Money is integer cents. Times are ISO 8601 in UTC. Every error body is `{"detail": "..."}`, where `detail` is one sentence that says what to fix. A missing resource returns 404. A request that does not fit its schema returns 422 with the first problem: the rule's own sentence, such as ``"`title` cannot be null, leave it out instead."``, or otherwise the field and what is wrong with it, such as ``"`title`: Field required."``. The 422 from a building lookup adds `near`, as below.

### Building

```json
{
  "id": "b_7f3a9c",
  "address": "7400 BALTIMORE AVE, COLLEGE PARK, MD, 20740",
  "lat": 38.9809,
  "lon": -76.9380,
  "footprint": [[-6.1, -4.0], [6.1, -4.0], [6.1, 4.0], [-6.1, 4.0]],
  "levels": 2,
  "height_m": 6.4,
  "roof_shape": "gable",
  "year_built": 1962,
  "living_area_sqft": 1840,
  "street_direction": [0.0, 1.0],
  "aerial_url": "/api/buildings/b_7f3a9c/aerial.jpg",
  "sources": [
    {"name": "US Census Geocoder", "url": "https://geocoding.geo.census.gov", "license": "Public domain", "used_for": "address match and coordinates"}
  ]
}
```

- `footprint` is one closed ring without the repeated last point, counterclockwise seen from above, as `[x, z]` pairs in the building's coordinates.
- `roof_shape` is `gable`, `hip` or `flat`.
- For a lookup from a picked point, `address` is the address as typed and `lat` and `lon` come from the building at that point. The rules below then measure from the picked point instead of the matched point, and reach 15 m instead of 60 m, so the building is the one under the click or next to it. `sources` starts with `{"name": "Contractor's pick on the aerial photo", "url": null, "license": null, "used_for": "location and building, because no address service knows this street number"}` in place of the geocoder.
- `footprint` comes from OpenStreetMap. When OpenStreetMap has no building at the address, it comes from USA Structures: the structure whose own address matches, and otherwise the nearest structure within 60 m that carries no other street number. With neither it is a 12 m by 9 m rectangle at the matched point. When no source names the address on the building, so that it was picked only because it is the nearest one to the matched point, `sources` says so in a `Chalkline estimate` entry.
- `levels` comes from OpenStreetMap or Maryland. Otherwise it is an estimate, and the estimate uses the height USA Structures measured when there is one.
- `year_built` and `living_area_sqft` are null when no source gives them.
- `street_direction` is a unit vector `[x, z]` in the building's coordinates. It points from the origin toward the nearest point of the building's street in OpenStreetMap. The street is the one the Census address names when OpenStreetMap has it near the building, and the nearest street otherwise. A footpath or a driveway counts only when no street is within 120 m. When OpenStreetMap does not answer or has no road within 120 m, or the building stands more than 130 m from the matched point, the same rule picks the street from the Census Bureau's TIGERweb roads. It is null when neither has a road there.
- `aerial_url` is the path of the building's aerial photo. The photo is a USGS NAIP image of the 200 m square centered on `lat` and `lon`, north up, 1536 pixels on a side. On the ground plane it covers X from -100 to 100 and Z from -100 to 100, with its top edge at Z = -100.
- `sources` lists every source that contributed a field. A guessed field names its rule, for example `{"name": "Chalkline estimate", "used_for": "height from levels at 3.2 m per level"}` with null `url` and `license`. The street side and the aerial photo each add an entry when they are known.

A source that does not answer does not fail the lookup. The API builds the Building from the sources that did answer, estimates the rest and remembers which sources it is still waiting for. The next lookup of the same address asks again. When fewer sources failed than last time, it saves the new answer as a new Building with a new `id`, and later lookups return that one. A project keeps the Building it was made with, so its pins and its agreement never move under it. A Building from a picked point is never looked up again, so it keeps what the sources gave when it was made. A source that answers and has nothing, such as no building near the point, is final and is not asked again.

The lookup does not fetch the photo. The first request for `aerial_url` does.

A lookup happens when `POST /api/projects` creates a job. The same matched address gives the same Building. An address no source can match returns 422 with a detail that says to check the street number and city. An address that matches only a street or an area, because it has no street number or one no source knows, returns 422 with a detail that names what matched and says to add or check the street number. Both 422 bodies carry `near`, the rough point to show the contractor: `{"detail": "...", "near": {"lon": -76.9297668, "lat": 38.9819712, "pinpoints": "street"}}`. `near` is null unless the typed address starts with a street number, so a bare street or town is still turned away. `pinpoints` is `street` when Nominatim matched the street and `area` when it matched a town or ZIP code. When nothing matched, `near` is the point Nominatim gives for the address without its first comma-separated part, and it is null when that matches nothing either. When the address services do not answer, so that nobody can tell whether the address exists, the lookup returns 503 with a detail that says to try again in a minute.

A lookup with `"picked": {"lon": -76.93, "lat": 38.98}` asks no address service and builds the Building from the picked point, rounded to 6 decimals. A point outside the United States, `lon` from -180 to -64 and `lat` from 17 to 72, returns 422 with a detail that says so. An address that does not start with a street number returns 422. Every picked lookup makes a new Building and changes no stored one, and a later lookup by address never returns a picked Building. A picked lookup never returns 503: a survey source that does not answer is estimated as usual, and a picked Building is not surveyed again.

Route:

- `GET /api/buildings/{id}/aerial.jpg` returns the photo as `image/jpeg`. The first request fetches it from USGS and stores it, and adds its entry to `sources`. The response has a one year cache header, or `no-cache` while the Building still waits for a source, because its center may move. When USGS does not answer, the route returns 503, stores nothing and tries again on the next request. An unknown building returns 404.

`app.buildings.service` exposes `find_or_create(session, address, picked=None) -> Building`, where `picked` is a `(lon, lat)` tuple, `get(session, building_id) -> Building | None`, `aerial_jpeg(session, building_id) -> bytes | None` and `footprint_contains(building, point) -> bool`, where `point` is `(x, z)` in the building's coordinates. It also exposes `LOOKUP_RESPONSES`, the OpenAPI entry for the 422 body with `near`, for any route that looks up a building. `find_or_create` raises `AddressNotFound` for an address no source can match, with the rough point in its `near` attribute, a `Near(lon, lat, pinpoints)` or None, and for a picked lookup of an address with no street number. It raises `SourcesUnavailable` when the address services did not answer, which a picked lookup never does. `aerial_jpeg` returns None for an unknown building and raises `SourcesUnavailable` when the photo service did not answer. Both errors are `app.shared.errors.DomainError` subclasses, as is every error a service raises. Each carries its `status_code`, and one handler in `app/main.py` turns it into the response.

### Project

A Project is what the UI calls a job. The API, the code and this file say project, and every word a person reads in the app says job.

```json
{
  "id": "p_9f2c4e7a1b3d5f60718293a4b5c6d7e8",
  "title": "Trim repair",
  "contractor_name": "Harlan & Sons",
  "customer_name": "Sam Rivera",
  "created_at": "2026-12-05T21:30:00Z",
  "agreed_at": null,
  "revision": 3,
  "building": { "...": "a Building" },
  "rooms": [
    {"id": "r_1", "name": "Living room", "kind": "living_room", "width_m": 5.2, "depth_m": 4.1, "height_m": 2.6, "level": 0, "center": [-3.5, 1.9], "layout": null}
  ],
  "lines": [
    {
      "id": "l_1",
      "position": 1,
      "title": "Replace the corner trim, front left",
      "reason": "Photo 2 shows rot along the bottom edge.",
      "status": "included",
      "price_cents": 45000,
      "space": "exterior",
      "anchor": {"position": [-6.1, 5.9, 4.0], "normal": [0, 0, 1]},
      "place": null,
      "questions": [
        {"id": "q_1", "author": "customer", "text": "Is paint included?", "created_at": "2026-12-05T21:40:00Z"}
      ],
      "photos": [
        {
          "id": "ph_0a1b2c3d4e5f60718293a4b5c6d7e8f9",
          "url": "/api/projects/p_9f2c4e7a1b3d5f60718293a4b5c6d7e8/lines/l_1/photos/ph_0a1b2c3d4e5f60718293a4b5c6d7e8f9.jpg",
          "thumbnail_url": "/api/projects/p_9f2c4e7a1b3d5f60718293a4b5c6d7e8/lines/l_1/photos/ph_0a1b2c3d4e5f60718293a4b5c6d7e8f9/thumbnail.jpg"
        }
      ]
    }
  ],
  "included_total_cents": 45000,
  "can_edit": false
}
```

- Every id is a short prefix, such as `p_` for a project, then 32 random hex digits, 128 bits, so a project id cannot be guessed. The customer's link is the project id and nothing else.
- `status` is `included`, `excluded` or `done`.
- `price_cents` is null for `excluded` and `done` lines. The API rejects a price on those with 422.
- A room's `kind` is `kitchen`, `bathroom`, `bedroom`, `living_room` or `other`. The viewer furnishes the first four with typical fixtures. `other` is an empty room.
- A room's `level` is the floor it is on: 0 is the ground floor, 1 the floor above it and -1 the basement. Its `center` is the middle of the room as `[x, z]` in the building's coordinates. Both are null for a room with no place in the house, and one is never null without the other. The API stores no floor plan. The web app works out which of the room's walls are outside walls from `center`, the room's size and `footprint`.
- A room's `layout` is null until the contractor places its doors, windows and fixtures. The viewer then draws typical ones in typical places. A layout is the shape below, in the room's own coordinates:

  ```json
  {
    "openings": [{"side": "north", "kind": "door", "center": 4.3, "bottom": 0, "width": 0.9, "height": 2.05}],
    "fixtures": [{"name": "sofa", "side": "north", "span": [0.4, 2.4]}]
  }
  ```

  `side` is the wall: `north` (-Z), `east` (+X), `south` (+Z) or `west` (-X). A distance along a wall runs clockwise seen from above: west to east on `north`, north to south on `east`, east to west on `south` and south to north on `west`. The north and south walls are `width_m` long, east and west `depth_m`. An opening's `kind` is `door` or `window`, `center` is its middle along the wall and `bottom` its height above the floor. A fixture's `span` is where it starts and ends along the wall, start first. Its `name` is one of `tub`, `toilet`, `vanity`, `fridge`, `counter`, `sink`, `range`, `dishwasher`, `upper_cabinets`, `bed`, `closet`, `sofa`, `media_console`. The viewer draws the depth and height of each fixture and the pieces that go with it: a mirror over a vanity, a hood over a range under upper cabinets, nightstands beside a bed, a rug and a coffee table in front of a sofa and a television on a media console.
- `space` is `"exterior"` or a room id of this project.
- `anchor` is the spot the contractor clicked on the model. It is null until they click one.
- `place` is where the contractor said the work is, in words. It is null or one of `front_wall`, `back_wall`, `left_wall`, `right_wall`, `front_left_corner`, `front_right_corner`, `back_left_corner`, `back_right_corner`, `roof`, `front_door`. Front is the side with the front door. Left and right are as a person sees them standing in the street, facing the front. A place is only for a line in `"exterior"`.
- A line is pinned when it has an `anchor` or a `place`. The pin shows at the `anchor` when there is one. Otherwise the web app works out the spot for the `place` from the building's geometry. The API stores the name and no coordinates for it.
- `position` starts at 1 and follows creation order. The web app shows a line's number in the grouped list instead.
- `included_total_cents` is the sum of `price_cents` over `included` lines.
- `author` is `customer` or `contractor`.
- `photos` lists the line's photos in the order they were added. Each has an `id`, a `url`, the path that serves the photo, and a `thumbnail_url`, the path that serves a copy at most 320 pixels on its long side. The JSON never holds the image. A line holds at most 20 photos.
- `can_edit` is true when the request carries the project's edit key.
- `revision` counts the scope changes. It starts at 0, and every route that adds, changes or removes a line, a room, a room's layout or a photo adds 1. A question and an agreement leave it as it is. Two responses with the same `revision` hold the same lines, rooms, photos and prices, and the one with more questions or a later `agreed_at` is the newer one.

### Edit key

Creating a project makes one edit key, such as `k_3fJqT0aX9mB2`. The API returns it once, in the response to `POST /api/projects`, and stores only its hash. A request sends it in the `X-Edit-Key` header. Every route that adds, changes or removes a line, a room, a room's layout or a photo needs it, and answers 403 with a detail that points at the contractor's link when the header is missing or wrong. Reading, viewing a photo, asking and agreeing need no key. Agreeing refuses the key: a request that carries the right one is the contractor's, and it returns 403.

Routes:

- `POST /api/projects` with `{"address", "title", "contractor_name", "customer_name", "picked"}` returns 201 and the Project with one more field, `edit_key`. `contractor_name` and `customer_name` may be empty strings. `picked` may be left out or null, and otherwise builds the Building from that point as above. An unmatched address returns 422 with `near` and an outage of the address services returns 503, both as above.
- `GET /api/projects/{id}`
- `POST /api/projects/{id}/rooms` with `{"name", "kind", "width_m", "depth_m", "height_m", "level", "center"}` returns 201 and the Project. `kind` defaults to `"other"`. A kind outside the list returns 422. `level` and `center` default to null. Each of these returns 422 with a detail that names the fix: one of the two without the other, a `level` that is not -1 and not a floor from 0 to `building.levels - 1`, and a `center` outside `building.footprint`. The API checks the center point only. The web app keeps the whole room inside the outline before it sends it.
- `DELETE /api/projects/{id}/rooms/{room_id}` returns the Project. Lines in that room move to `"exterior"` with a null anchor and a null place, and keep their questions and photos.
- `PUT /api/projects/{id}/rooms/{room_id}/layout` with a layout as above replaces the room's layout and returns the Project. An opening or a fixture that runs past the end of its wall, or an opening taller than the room, returns 422 with a detail that names the field to fix. A layout holds at most 24 openings and 40 fixtures, and more returns 422. A layout equal to the saved one changes nothing: `revision` and `agreed_at` stay as they are.
- `DELETE /api/projects/{id}/rooms/{room_id}/layout` sets the room's `layout` back to null and returns the Project. On a room whose `layout` is already null it changes nothing.
- `POST /api/projects/{id}/lines` with `{"title", "reason", "status", "price_cents", "space", "anchor", "place"}` returns 201 and the Project. `reason` may be empty. `space` defaults to `"exterior"`. `anchor` and `place` may be null. A `place` on a line in a room returns 422 with a detail that says to set `space` to `"exterior"` or `place` to null.
- `PATCH /api/projects/{id}/lines/{line_id}` with any subset of those fields returns the Project. A PATCH that sets an `anchor` clears the `place`, because the contractor picked the exact spot by hand, unless the same PATCH sets a `place` too. A PATCH that moves the line to another `space` clears both. A `place` on a line that ends up in a room returns 422 as above.
- `DELETE /api/projects/{id}/lines/{line_id}` returns the Project. The line's questions and photos go with it.
- `POST /api/projects/{id}/lines/{line_id}/photos` takes the photo as the raw request body with `Content-Type: image/jpeg`, and returns 201 and the Project. There is no JSON and no form around the image. Another content type returns 415. A body over 2 MB returns 413 with a detail that says to shrink the photo to 1600 pixels on its long side. A body that does not start like a JPEG, or does not decode as one, returns 422, and so does a photo over 40 megapixels. The API decodes the photo, turns it upright from its EXIF orientation and encodes it again as a JPEG, so the stored photo keeps none of the EXIF data, such as the location, and none of the bytes after the image. It makes the thumbnail at the same time. A 21st photo on a line returns 422 with a detail that says to remove one first.
- `DELETE /api/projects/{id}/lines/{line_id}/photos/{photo_id}` returns the Project.
- `GET /api/projects/{id}/lines/{line_id}/photos/{photo_id}.jpg` returns the photo as `image/jpeg` with the headers `Cache-Control: private, max-age=31536000, immutable` and `X-Content-Type-Options: nosniff`. A stored photo never changes. A photo that was removed, or one asked for through another project or line, returns 404.
- `GET /api/projects/{id}/lines/{line_id}/photos/{photo_id}/thumbnail.jpg` returns the photo scaled to at most 320 pixels on its long side, as `image/jpeg` with the same headers and the same 404s. A photo kept before thumbnails existed gets its thumbnail on the first request for it.
- `POST /api/projects/{id}/lines/{line_id}/questions` with `{"text"}` returns 201 and the Project. The author is `contractor` when the request carries the edit key and `customer` when it does not.
- `POST /api/projects/{id}/agreement` with `{"revision"}` sets `agreed_at` to now and returns the Project. `revision` is the `revision` of the Project the customer was reading. When the scope has changed since, the API records no agreement and returns 409 with the detail "The scope changed while you were reading it. Read it again, then agree." The web app then loads the project again and shows that detail, so the customer reads the new scope before agreeing. A request with the project's edit key returns 403 with the detail "Only the customer agrees to the scope. Send them the customer's link and they agree from there." `agreed_at` records that someone with the customer's link agreed, not who that person was.

Limits. Each of these returns 422 with a detail that names the field and the limit:

- `address` and `title` at most 200 characters, `contractor_name`, `customer_name` and a room's `name` at most 100, `reason` and a question's `text` at most 2000, and `space` at most 64.
- `price_cents` from 0 to 1000000000, which is $10,000,000.
- Every number in a room, a layout or an `anchor` must be finite. JSON `NaN` and `Infinity`, and numbers too large for a double, are refused.
- A project holds at most 500 questions across its lines. The next one returns 422 with a detail that says to talk the rest over in person.

A request body over 64 KB returns 413, except a photo, which may be up to 2 MB. The API stops reading a body once it passes its limit.

Every route that adds, changes or removes a line, a room, a room's layout or a photo sets `agreed_at` back to null and adds 1 to `revision`. A question does neither, and neither does a layout route that leaves the layout as it was.

## Web

### What `buildings/index.ts` exports

```ts
export type Building = z.infer<typeof buildingSchema>
export type RoomKind = 'kitchen' | 'bathroom' | 'bedroom' | 'living_room' | 'other'
export type FixtureName =
  | 'tub' | 'toilet' | 'vanity' | 'fridge' | 'counter' | 'sink' | 'range' | 'dishwasher'
  | 'upper_cabinets' | 'bed' | 'closet' | 'sofa' | 'media_console'
export type RoomLayout = {
  openings: { side: 'north' | 'east' | 'south' | 'west'; kind: 'door' | 'window'; center: number; bottom: number; width: number; height: number }[]
  fixtures: { name: FixtureName; side: 'north' | 'east' | 'south' | 'west'; span: [number, number] }[]
}
export type Room = {
  id: string
  name: string
  kind: RoomKind
  width_m: number
  depth_m: number
  height_m: number
  setting: {
    outsideWalls: readonly ('north' | 'east' | 'south' | 'west')[]
    doorWall: 'north' | 'east' | 'south' | 'west'
    belowGround: boolean
  } | null
  layout: RoomLayout | null
}
export type Space = { kind: 'exterior'; building: Building } | { kind: 'room'; room: Room }
export type Pin = {
  id: string
  label: string
  status: 'included' | 'excluded' | 'done'
  position: [number, number, number]
  normal: [number, number, number]
  title: string
  price: string | null
  description: string
}
export type Placement = { position: [number, number, number]; normal: [number, number, number] }
export type Place =
  | 'front_wall' | 'back_wall' | 'left_wall' | 'right_wall'
  | 'front_left_corner' | 'front_right_corner' | 'back_left_corner' | 'back_right_corner'
  | 'roof' | 'front_door'

export const PLACES: readonly Place[]
export function placeOnBuilding(building: Building, place: Place): Placement

export type Point2 = readonly [number, number]
export type RoomSize = { width_m: number; depth_m: number }
export type HouseSpot = 'front_left' | 'front' | 'front_right' | 'left' | 'middle' | 'right' | 'back_left' | 'back' | 'back_right'
export type RoomPlace = {
  level: number
  center: Point2
  fits: boolean
  outsideWalls: ('north' | 'east' | 'south' | 'west')[]
  doorWall: 'north' | 'east' | 'south' | 'west'
  where: HouseSpot
  description: string
}

export const BASEMENT_LEVEL = -1
export function floorName(level: number): string
export function floorsOf(building: Building): number[]
export function houseSize(building: Building): RoomSize
export function placeRoom(building: Building, size: RoomSize, wanted: { level: number; center: Point2 }): RoomPlace
export function roomInHouse(building: Building, room: Omit<Room, 'setting'> & { level: number | null; center: Point2 | null }): Room
export function startingSpot(building: Building, size: RoomSize, preferences: readonly HouseSpot[], taken: readonly (RoomSize & { center: Point2 })[]): Point2

export type FloorPlanRoom = RoomSize & { center: Point2; id: string; name: string }
export function FloorPlan(props: {
  building: Building
  level: number
  rooms: readonly FloorPlanRoom[]
  marked: (RoomSize & { center: Point2; name: string; caption?: string }) | null
  onMove?: (center: Point2) => void
}): JSX.Element

export function RoomPlanEditor(props: {
  room: Room
  onSave: (layout: RoomLayout) => Promise<boolean>
  onUseTypical: () => Promise<boolean>
  onDone: () => void
}): JSX.Element

export function SpaceViewer(props: {
  space: Space
  pins: Pin[]
  selectedPinId: string | null
  hotPinId: string | null
  onSelectPin: (id: string | null) => void
  onHoverPin: (id: string | null) => void
  placing: boolean
  onPlace: (placement: Placement) => void
}): JSX.Element

export type LonLat = { lon: number; lat: number }
export type Near = { lon: number; lat: number; pinpoints: 'street' | 'area' }
export function nearFrom(error: unknown): Near | null
export function SpotPicker(props: { near: Near; picked: LonLat | null; onPick: (spot: LonLat) => void }): JSX.Element

export const buildingSchema: z.ZodType
export const roomKindSchema: z.ZodType<RoomKind>
export const roomLayoutSchema: z.ZodType<RoomLayout>
export const pinStatusSchema: z.ZodType<'included' | 'excluded' | 'done'>
export const placementSchema: z.ZodType<Placement>
```

- `nearFrom` returns the `near` of a 422 from a lookup, and null for any other error or a 422 without one.
- `SpotPicker` shows the USGS Imagery Only photo around `near`, 600 m across for a street and 2400 m for an area, north up. Dragging or the arrow keys move it, Zoom in and Zoom out step from 300 m to 2400 m, and a click or Enter at the center cross calls `onPick` with the spot rounded to 6 decimals. Until the photo for the current view loads, a click or Enter picks nothing. It marks `picked` on the photo.

- `placeOnBuilding` turns a named place into a spot on the outside surface of the model. The front is the wall the model gives the front door. A wall pin sits at mid height on the longest wall that faces that side, on a stretch clear of doors and windows. A corner pin sits about 1 m up on the footprint corner furthest toward those two sides. The roof pin lies on the roof surface, on the slope that faces the street. The front door pin sits on the door.
- `SpaceViewer` fills its parent element. The parent sets the size.
- `buildingSchema` reads a missing `street_direction` or `aerial_url` as null.
- `pinStatusSchema` and `placementSchema` let `projects` parse a line's `status` and `anchor` with the same shapes the viewer draws.
- The front wall is the longest wall that faces `street_direction`, or south when it is null. The front door, the walk and the garage go on that wall.
- The viewer opens on the front wall, turned to a three quarter angle. This is the start view.
- The viewer has six look-around buttons in a group named "Look around". "Turn left" and "Turn right" turn the model one 30 degree step, the way a drag to that side does. "Zoom out" and "Zoom in" step the distance. The top view looks straight down with the front wall at the bottom. Its button is named "Aerial photo" when the building has an `aerial_url`, and "From above" otherwise and in a room. "Start view" goes back to the start view. Holding a turn or zoom button repeats it. The top view button and the start view button carry `aria-current` while the camera is on that view.
- Outside, a line beside the buttons says what is in view, such as "Looking at the front right corner". It names the front, the back, the left side, the right side or one of the four corners, with left and right as a person standing in the street sees them. The front reads "Looking at the front, from the street" when `street_direction` is known. From above it reads "Looking down from above". In a room it names no side.
- When the model itself has keyboard focus, the left and right arrow keys turn it, the up and down arrow keys tilt it, plus and minus zoom, and Home goes back to the start view.
- A move that a button or a key starts eases. It is instant under `prefers-reduced-motion`.
- A hint over the model teaches the gesture for the device: drag and scroll for a mouse, one finger and a pinch for a touch screen, the keys when the model has keyboard focus. The hint leaves when the person first moves the model and stays away for the rest of the browser session. It hides while a pin is selected.
- In a viewer narrower than 700 px the buttons stack as a rail on the left edge. On a touch screen that rail leaves out the two zoom buttons, because a pinch zooms.
- The viewer draws a lawn, street, sidewalk, trees and shrubs around the building. When `aerial_url` is set, the photo has loaded and the camera looks down at 62 degrees or steeper, as in the top view, the viewer lays the photo on the ground instead, north toward -Z, at its real size of 200 m, with its edge faded into the haze.
- `label` is the line's number in the scope list, as text such as `"3"`. The list groups lines by status, and numbers run from the top of the list down. The viewer draws the label on the pin.
- `description` is the pin's accessible name, such as `"Line 4, Not in the price: Garage door trim"`.
- The selected pin shows `title` and `price` in a label beside it. No other pin shows them. The label stays inside the viewer and off the look-around buttons and anything the page lays over the viewer.
- Selecting a pin moves the camera to face it and keeps most of the building in view. Clicking empty space calls `onSelectPin(null)`.
- `hotPinId` is the pin whose line the pointer is over in the list. The viewer enlarges it. `onHoverPin` reports the pin under the pointer, or null.
- While `placing` is true, the cursor shows where a pin would land on the surface, and a click calls `onPlace` with the surface point and its normal. A click does not select pins while placing.
- A room of a kind other than `other` is drawn with typical fixtures for that kind, sized and placed from the room's measurements. They are a sketch of where such fixtures usually go, not a survey of the real room. A fixture is a surface like a wall: a pin can land on a counter or a tub. A tall fixture, such as a fridge or upper cabinets, is cut away together with the wall it stands against.
- A room whose `setting` is null has its door by the east end of the north wall and, when it is furnished, its window on the west wall. An `other` room keeps the door at 72 percent along the north wall, or by the corner when the wall is too short for that.
- A room with a `setting` gets a window on each wall in `outsideWalls` except `doorWall`, and its door on `doorWall`. A room with no outside wall has no window. When `belowGround` is true the windows are small and sit just under the ceiling. The fixtures follow: the layouts are the same ones, turned so the door and the first window are where the room has them.
- A room whose `layout` is not null is drawn from it: its doors and windows, and each fixture on its wall and span. A room with a null `layout` is planned with its door on the back wall, then turned to put its door and windows where the room has them, and mirrored when that takes it. Saving its typical layout draws the same room, except that a mirrored room's fixtures keep their own handedness, so a tub's spout may move to its other end.
- `RoomPlanEditor` draws the room from above with the front wall at the bottom, and starts from the room's `layout` or, when that is null, the typical one. Each door, window and fixture is an item, a button named for its wall, such as "Toilet on the front wall". Dragging one along a wall or onto another wall moves it to the nearest stretch of that wall clear of the doors' swing, the space in front of the windows and the other fixtures, and saves on drop. A sink, a range or a dishwasher may sit inside a counter. An item with no room on the wall it is dropped on stays where it was. A drag starts once the pointer moves more than 5 px. With an item focused, the arrow keys along its wall slide it one foot, five feet with Shift, and Delete removes it. "Add" puts a new door, window or fixture on the first wall with room for it. Every change calls `onSave` with the whole layout, one change at a time: while one saves, the items, "Add", "Remove" and "Go back to the typical layout" wait. A drop that leaves the layout as it was saves nothing. "Go back to the typical layout" shows only when the room has a saved `layout`, and calls `onUseTypical`.
- `floorName` gives the name people use for a floor: "First floor" for level 0, "Second floor" for level 1, "Basement" for any level below 0. `floorsOf` lists the levels a room can be on, the basement first.
- `houseSize` is the size of the box around the footprint, with the width along the front wall.
- `placeRoom` takes the spot a caller wants and answers with the nearest spot where a room of that size lies inside the footprint. A room within 0.25 m of an outside wall moves flush against it. `fits` is false when the room is too big for the footprint at any spot. `outsideWalls` lists the room's walls that lie on the footprint, `doorWall` is the inside wall that faces the middle of the house most, and `description` is words such as "First floor, front left corner of the house", with front, back, left and right as in `Place`.
- `roomInHouse` turns a room as the API stores it into the viewer's `Room`, with a null `setting` when the room has no place.
- `startingSpot` picks a first spot for a new room: the first of `preferences` that shares the least floor with the rooms in `taken`.
- `FloorPlan` draws the footprint from above with the street at the bottom, labelled "Street", the `rooms` by name and the `marked` room in tape yellow with a mark on each wall that gets a window. Without `onMove` it is a picture with a text alternative. With `onMove` a click or a tap on the plan asks to put the marked room there, a drag moves it, the arrow keys move it one foot and five feet with Shift, and a line of text under the plan says where the room is. The caller holds the center and passes it back in `marked`.
- An included pin is blue with white text, a done pin is ink with white text, and an excluded pin is white with ink text and a dashed ink ring. The lists draw the same three badges.
- Tape yellow `#F5C518` marks the selected or hot line, on the model and in the list.
- The viewer keeps its own controls in the bottom left corner, or on the left edge when it is narrow. The page puts the job in the top left, the place bar in the top right, the placing prompt in the top center and the legend in the bottom right. On a phone the place bar is a strip under the model.
- The viewer measures its own controls and what the page lays over it when a space opens and when it changes size. The start view and the top view fit the building into the part left clear, and the middle of that part is where the camera looks.

### What `projects/index.ts` exports

```ts
export { ProjectsPage } from './ProjectsPage.tsx'
export { StartPage } from './StartPage.tsx'
```

- `StartPage` is the page at `/`.
- `ProjectsPage` is the page at `/p/:projectId`. It reads the edit key from the fragment, `#key=`, so the key stays out of the Referer header and the server logs. A link with `?key=` still opens, and the page moves the key to the fragment in place.

### Pages, owned by `projects`

- `/` asks for an address and a job title, creates the project and goes to `/p/{id}`. It also shows the sample job, "Trim, siding and door repair" on 7403 Dartmouth Ave, and the jobs this browser opened before with editing on. Each recent job has a Remove button, so a contractor can clear it before handing the device to a customer. `web/src/projects/sampleJob.json` holds the sample job's address, title and six lines, and `scripts/demo` creates the same job.
- `/p/{id}#key={edit_key}` is the contractor's workspace. In a room, "Arrange the room" opens the `RoomPlanEditor` in place of the small house plan. The customer's view of a room with a saved layout says the contractor placed its doors, windows and fixtures. A new line outside asks "Where on the building?". The contractor either picks a named place, and the line is added already pinned, or chooses to click the spot, and the page asks for the click. "Move the pin" on a line placed by name asks for a click, and the click replaces the place.
- `/p/{id}` is the customer's view of the same project. It can ask and agree, and cannot change the scope.

The page shows the contractor's workspace when the API answers `can_edit: true`, so a link with a wrong key opens the customer's view.

On an open line the contractor adds a photo from the phone's camera or from a file. Before the upload the browser scales the photo down to at most 1600 pixels on its long side and encodes it again as a JPEG through a canvas. That keeps the upload under the API's limit, and the new file carries none of the location or device data a phone writes into a photo. Both pages show a line's photos as thumbnails on the open line and a count on the closed line, open a photo large with previous and next, and include the photos in the printed copy. The thumbnails and the printed copy load `thumbnail_url`. Only the large view loads `url`. The thumbnails wrap into rows, so a full line of 20 fits on a phone. Every image has alt text that names its line, such as "Photo 1 of 2 for Replace the rotted corner board".

The place bar says what the model shows, "Outside" or a room with its place in the house, and opens a list of every place, with the rooms grouped by floor. "Add a room" is a button beside it, on the contractor's page only. In a room the bar also shows a small plan of that floor.

"Add a room" asks three questions in one dialog: what room it is, where it is and how big it is. Each kind of room comes with a name, a typical size in feet that fits this house and a usual spot, so the contractor can add it without typing. The contractor places the room on the plan of the chosen floor. The dialog sends sizes in meters.

The 3D model is the main thing on both pages. It fills the window, and the scope list, the totals and the line details sit around it without covering the building.

## Ports

The API runs on 8000 and the web app on 5173. An agent working in its own worktree must not start servers on those ports. Use 8000 plus N and 5173 plus N where your brief gives N, and pass `API_URL` to Vite when the API port changes.
