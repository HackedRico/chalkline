# Chalkline: showing a room as it really is

Research date: 5 Dec 2026. This builds on [realistic-3d.md](realistic-3d.md), [building-data.md](building-data.md) and [scope-and-trust.md](scope-and-trust.md) and does not repeat them. Today a room is a rectangle from its size and kind. `roomOpenings` in `web/src/buildings/room.ts` places one door and the windows by rule, and `furnish` in `web/src/buildings/furnishings/` places typical fixtures in typical spots.

**Status after #21.** Step 1 of the recommendation shipped. The contractor drags a room's doors, windows and fixtures on a flat plan in `RoomPlanEditor`, and the 3D view draws the room from that layout. The stored layout follows the room `layout` in [docs/contract.md](../contract.md), which has no `source` field and uses the fixture names the builders already had. The record shape and fixture names proposed below are the research as written, not the shipped API.

Evidence labels: **[read]** read on the linked page during this research, **[search]** seen only in a search result summary, **[tested]** run or inspected in this repo, **[memory]** from prior knowledge and not checked today, **[inferred]** my judgement from the facts around it. No accounts were created and no terms were accepted.

## Recommendation

**Hackathon build, ranked:**

1. **Store the room's real layout, and let the contractor drag doors, windows and fixtures into place.** Add a `layout` record to a room: its openings, and each fixture as a wall side and a span along that wall. The existing fixture builders already take exactly that, so the drawing code stays. This needs no capture and works on every phone and every job. Every other option below fills in the same record, so build it first. About one day.
2. **Import an Apple RoomPlan scan into that record.** The contractor scans the room with a LiDAR iPhone in a free app that saves the raw RoomPlan USDZ. They upload it, and the browser reads it with the `USDLoader` already in this repo's three.js. Each scanned wall, door, window, toilet, tub, sink and cabinet snaps into the same layout record. About one more day. It needs a LiDAR iPhone Pro for the demo, and one real scan file to test against before anything else.
3. **Optional: a Claude vision suggestion from the line photos already on the job.** It proposes which fixtures the room has and which wall each one is on, and the contractor confirms by dragging. Present it as a suggestion only. Vision models are weak at distances, see the photo section.

Skip for the hackathon: floor plan parsing, 360 tours, Matterport, few-photo 3D reconstruction, and listing or permit plans.

**Longer term, ranked:**

1. A small iOS capture app, for example `expo-roomplan`, that uploads RoomPlan's `CapturedRoom` JSON rather than the USDZ. The JSON carries type, size, a 4x4 transform, polygon corners and the parent wall of every door and window. Use multi-room `CapturedStructure` to scan a whole floor. This also means moving the room model from four sides to a polygon of walls.
2. Hover's interior API as the route for contractors without a LiDAR iPhone, including Android. It returns walls, doors, windows and cabinets as JSON from an 8-photo capture, priced per project.
3. Floor plan image upload with click-to-trace, for the shell only, when the homeowner has their own plan.

Never: Zillow, Redfin, Realtor.com or MLS floor plans, and bulk-collected county permit drawings. See the last option.

## Options at a glance

| Option | What it captures | Cost and license | On site | Integration into this app | Fixture placement |
|---|---|---|---|---|---|
| Drag in the sketch | Whatever the contractor places | Free, our code | Contractor looks at the room or a photo | 1 day, our own data | As good as the contractor's eye |
| RoomPlan scan, USDZ via an app | Walls, doors, windows, openings, 16 object types as boxes | Free to $7 apps; LiDAR iPhone Pro | 1 to 5 min walk per room | 1 day for import, after one test scan | Measured, about 1 to 4 in per users |
| RoomPlan, own app, JSON | Same plus transforms, polygon walls, parent IDs, multi-room | Free API; native or Expo app | Same | 1 to 2 weeks | Same |
| Photos, Claude vision | Which fixtures and roughly which wall | Per-image tokens | None beyond today's line photos | 1 to 2 days | Wall right for most big items, distances off by 0.5 to 1 m |
| Photos, 3D reconstruction | Point cloud from overlapping shots | Mostly non-commercial weights; GPU | 20+ planned overlapping shots | Weeks | Fails on 3 to 6 scope photos |
| 360 tour, Matterport | Tour, mesh, floor plan; room outlines on Enterprise | From $90/mo; structured data Enterprise only | Phone or 360 camera walk, hours to process | Days to weeks; depends on plan | Doorways yes, windows and fixtures no |
| Hover interiors | Walls, doors, windows, cabinets as JSON | $29 to $89 per project; API included | 8 photos per room, about 3 h to process | Days | Good per vendor, not tested independently |
| Floor plan image | Walls, doors, windows; fixtures only if drawn | Free to trace; parsers paid or non-commercial | Homeowner finds the plan | 2 to 3 days to trace | Plan symbols only, often none |
| Listings, MLS, permits | Plans exist | Copyrighted; terms forbid use | n/a | n/a | Not usable |

## 1. Contractor drags fixtures, doors and windows: the baseline

**What it captures.** Whatever the contractor knows about the room: which wall the door is on and where along it, the windows, and where the tub, toilet and vanity sit. Today the contractor cannot correct any of it. The only inputs are size, kind and the room's spot in the house, which sets the outside walls and door wall through `roomPlace.ts` [tested].

**Cost and license.** Our own code.

**On site.** Nothing new. The contractor already stands in the room to take scope photos. They can also do it later from those photos.

**Integration.** The code is close to ready for it [tested, read in this repo]:

- Every fixture builder takes a `Slot`, which is a wall and a span along it: `toilet({ wall, span })`, `tub`, `vanityCabinet`, `sink`, `range`, `fridge`, `sofa`, `bed` and others in `furnishings/*.ts`.
- `keepClear(room)` in `placement.ts` reads `roomOpenings(room)`. Stored door and window positions would steer the typical layout even before a fixture is moved.
- Doors and windows already have one shape, `RoomOpening` in `room.ts`, with side, center, bottom, width and height.

So a stored layout is a list of openings plus a list of `{ fixture, side, span }`, rendered by the same builders. Dragging means raycasting to the floor, projecting onto the nearest wall and clamping the span. `firstSlot` and `freeSpans` already compute where a fixture fits.

**Failure modes.** It is only as true as the contractor's attention, and the customer cannot tell a dragged layout from a measured one unless the app says which it is. Kitchen counters are built as runs between other fixtures, not as single items, so they need a "counter run" record of their own [tested, read in `kitchen.ts`]. Rooms that are not rectangles still cannot be shown.

**Why first.** Every capture option below produces this same record. With it in place, a scan, a photo suggestion or a traced plan becomes an importer rather than a new renderer. Without it, each option needs its own drawing path.

## 2. Phone LiDAR scans: Apple RoomPlan and the apps around it

**What it captures.** RoomPlan runs on iOS and iPadOS 16 or later on LiDAR devices, which means iPhone 12 Pro and later Pro models and iPad Pro [read: [Apple RoomPlan docs](https://developer.apple.com/documentation/roomplan), [WWDC22 10127](https://developer.apple.com/videos/play/wwdc2022/10127/), [magicplan device note](https://help.magicplan.app/scan-a-room-with-the-camera-of-your-mobile-device-android)].

- Surfaces: wall, floor, window, opening, and door with an open or closed flag [read: [Surface.Category](https://developer.apple.com/documentation/roomplan/capturedroom/surface/category-swift.enum)].
- Objects, exactly 16: bathtub, bed, chair, dishwasher, fireplace, oven, refrigerator, sink, sofa, stairs, storage, stove, table, television, toilet, washerDryer. Cabinets come out as `storage` [read: [Object.Category](https://developer.apple.com/documentation/roomplan/capturedroom/object/category-swift.enum)]. That list covers every fixture Chalkline draws today.
- Each element has an identifier, a type, dimensions, a 4x4 transform, a confidence and a story. Surfaces also have polygon corners, a curve and a parent identifier, so a window knows its wall [read: [Surface](https://developer.apple.com/documentation/roomplan/capturedroom/surface), [Object](https://developer.apple.com/documentation/roomplan/capturedroom/object)].
- iOS 17 added multi-room `CapturedStructure`, polygon and curved walls, polygon floors, room sections such as bathroom and kitchen, and attributes for chairs, sofas, storage and tables. There are no sink or tub subtypes [read: [WWDC23 10192](https://developer.apple.com/videos/play/wwdc2023/10192/), [CapturedRoom.Attribute](https://developer.apple.com/documentation/roomplan/capturedroomattribute)]. I found nothing new documented for iOS 18 or 26 [read: [forum thread](https://developer.apple.com/forums/thread/788885)].
- Accuracy: Apple reports 95% precision and recall for walls and windows, 90% for doors, and about 91% for objects at a loose 30% box overlap, with chairs weakest [read: [Apple ML research](https://machinelearning.apple.com/research/roomplan)]. Apple gives no dimension error figure. Users report 1 to 4 inches [search: [McNeel forum](https://discourse.mcneel.com/t/introducing-room-scan/152378)] and in one case about 15 cm [search: [Apple forum](https://developer.apple.com/forums/thread/712500)].

**Export.** `CapturedRoom` is `Codable`, so a custom app can upload it as JSON. Apple's own sample writes a `Room.json` [read: [CapturedRoom](https://developer.apple.com/documentation/roomplan/capturedroom), [custom models sample](https://developer.apple.com/documentation/roomplan/providing-custom-models-for-captured-rooms-and-structure-exports)]. The USDZ export has three modes: parametric boxes, a triangle mesh, or catalog models. A metadata file maps USD node names to element IDs [read: [USDExportOptions](https://developer.apple.com/documentation/roomplan/capturedroom/usdexportoptions), WWDC23 10192]. In a parametric USDZ, walls sit under `Arch_grp` and objects under `Object_grp`, with names like `Wall0`, `Door0` under its wall, `Storage0` and `Toilet0`. Each node carries `customData` with its category and UUID [read: [daftcraft write-up](https://daftcraft.co.jp/archives/4004), [iOSDC 2024 slides](https://speakerdeck.com/alt9800/roomplan-for-iosdcjapan2024)].

**Apps that export it without writing Swift.**

| App | What the user gets | Cost | Keeps object types? |
|---|---|---|---|
| "RoomPlan - Interior 3D Scanner" (Heliogram) | Raw RoomPlan USDZ or USD | Free for 5 models, then $4.99 to $6.99 once | Yes, it is the raw export [read: [App Store](https://apps.apple.com/app/id1658425563)] |
| Room(Scan) | USDZ, PDF, CSV, PNG | $4.99/mo or $49.99 lifetime | Likely, not confirmed [read: [App Store](https://apps.apple.com/us/app/id6447059850)] |
| RoomTrace, Synergetic Rooms | List JSON and USDZ | Not checked | Not confirmed [search: [RoomTrace](https://apps.apple.com/us/app/roomtrace/id6762636021), [Synergetic](https://apps.apple.com/us/app/-/id6746970723)] |
| Polycam | Mesh formats; Business adds a layered DXF floor plan with fixtures | Free to $300/user/yr, see realistic-3d.md | Not confirmed for USDZ; no JSON documented [search: [Polycam help](https://learn.poly.cam/hc/en-us/articles/27756102599572)] |
| magicplan | PDF, SVG, DXF, IFC, OBJ, USDZ; only USDZ has objects. API uses an XML format | Per project, 10 a month minimum, $40 per extra | Not stated [read: [formats](https://help.magicplan.app/export-formats), [API](https://apidocs.magicplan.app/), [pricing](https://www.magicplan.app/pricing)] |
| Canvas, now Twindo | OBJ free; paid scan-to-CAD from $0.18/sqft 2D, $0.26/sqft 3D | iOS 18+, LiDAR | No, CAD drafting by people [read: [App Store](https://apps.apple.com/us/app/canvas-lidar-3d-measurements/id1169235377)] |
| RoomScan Pro | DXF, IFC, OBJ, XML, ESX; no USDZ or JSON | €9.99/mo | No [read: [App Store](https://apps.apple.com/de/app/roomscan-lidar/id1504050801?l=en)] |

**Can the web app import the export directly? Yes, for a raw RoomPlan USDZ.**

- This repo has three.js 0.187.0. Its `USDLoader` reads USDA text and USDC binary, inside a USDZ too. [tested: `web/node_modules/three/examples/jsm/loaders/USDLoader.js` and `usd/USDCParser.js`]. USDC support landed in r183 [read: [three.js PR 32704](https://github.com/mrdoob/three.js/pull/32704)]. Before r179 the loader read USDA only [memory], which is why older advice says to convert on a server.
- I wrote a small USDA file shaped like a RoomPlan export, with `Room/Object_grp/Toilet0` and `Room/Arch_grp/Wall0`, and parsed it with this repo's `USDLoader` in Node. Prim names came through as `object.name`, and the transforms placed the toilet box and the wall at the right coordinates [tested, script in the session scratchpad]. The loader does not copy `customData` into `userData` [read: [three.js dev source](https://github.com/mrdoob/three.js/tree/dev/examples/jsm/loaders/usd)], so read the type from the name prefix.
- Not tested: a real RoomPlan USDC file end to end. **Get one scan from a LiDAR iPhone and load it before building anything else.** If the parser fails on it, convert on the API with `usd-core` (PyPI, Python 3.11 to 3.14) [read: [usd-core](https://pypi.org/project/usd-core/)] and send JSON to the browser. Blender is not a fallback: it imported parametric RoomPlan exports with no surfaces [read: [Apple forum](https://developer.apple.com/forums/thread/724014)].

**On site.** Walk the room with the phone for 1 to 5 minutes. Apple advises against scans over 5 minutes, rooms over 9 by 9 m, light under 50 lux, and full-height mirrors or glass [read: WWDC22 10127].

**Failure modes.**

- Android has no equivalent. ARCore has no structured room API, and magicplan on Android falls back to drawing [search: [ARCore issue](https://github.com/google-ar/arcore-android-sdk/issues/1772); read: magicplan device note].
- Missed doors. One developer scanned two doors and got none [read: [Apple forum](https://developer.apple.com/forums/thread/730590)].
- Since iOS 26.4, users report rooms off by 4 to 6 inches [read: [Apple forum](https://developer.apple.com/forums/thread/849917)]. Also scene size errors, corrupt captures and missing floors [search: [775945](https://developer.apple.com/forums/thread/775945), [727808](https://developer.apple.com/forums/thread/727808)].
- Scanned rooms are rarely perfect rectangles and are not aligned to the house. The importer has to pick a main axis and fit a rectangle, or the model has to move to polygon walls.
- `storage` is every cabinet, closet and dresser. The room kind has to decide what it becomes.
- The look is still boxes. RoomPlan gives positions and sizes, not finishes, so Chalkline keeps drawing its own fixture models at the scanned places. That is a strength for pinning [inferred, matches realistic-3d.md].

## 3. Photos: the contractor's scope photos or a short video

Chalkline already stores up to six photos per scope line, at 1600 px on the long side [tested: README "Limits"].

**Vision model, Claude or similar.**

- Claude takes up to 600 images per API request, or 100 on 200k-context models. Limits are 8000 by 8000 px and 10 MB each. An image costs about one token per 28 by 28 px block, capped at 4,784 tokens on Claude 4.7 and later. Anthropic states that "coordinate and localization outputs are approximate" [read: [Claude vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)].
- On VSI-Bench, GPT-4o scored 5.3 on absolute distance, 38.2 on room size and 37.0 on relative distance, against humans at 47.0, 45.9 and 94.7. Gemini 1.5 Pro scored 30.9, 43.6 and 51.3 [read: [VSI-Bench](https://arxiv.org/html/2412.14171)]. GPT-5 later reported 34.5 on absolute distance and 73.3 on room size [search: [arXiv 2508.13142](https://arxiv.org/pdf/2508.13142)]. On 3DSRBench, Claude 4 Sonnet scored about 62 and humans about 95 [search: [arXiv 2511.07403](https://arxiv.org/pdf/2511.07403)].
- On drawings, models read text well, at 0.95, but count doors and windows at 0.40 to 0.55 [read: [AECV-Bench](https://arxiv.org/abs/2601.04819v1)].

**3D reconstruction from photos.**

- COLMAP wants each object in 3 or more images, steps between shots, and no white walls [read: [COLMAP tutorial](https://colmap.github.io/tutorial.html)]. Apple Object Capture asks for about 70% overlap [search: [Apple forum](https://developer.apple.com/forums/thread/718524)]. Scope photos are close-ups of one item each, so they share almost nothing [inferred].
- Learned models that work from few views mostly carry non-commercial weights:
  - DUSt3R and MASt3R are CC BY-NC-SA [read: [dust3r](https://github.com/naver/dust3r), [mast3r](https://github.com/naver/mast3r)].
  - Pi3 weights are CC BY-NC [read: [Pi3](https://github.com/yyfz/Pi3)].
  - SpatialLM and SceneScript are CC BY-NC and need a point cloud as input [read: [SpatialLM](https://huggingface.co/manycore-research/SpatialLM1.1-Qwen-0.5B), [SceneScript](https://github.com/facebookresearch/scenescript)].
- The commercial ones:
  - VGGT-1B-Commercial is gated and its output is not in metres [read: [VGGT](https://github.com/facebookresearch/vggt), [paper](https://arxiv.org/html/2503.11651v1)]. Replicate hosts it at about $0.04 a run [read: [Replicate](https://replicate.com/vufinder/vggt-1b)].
  - MapAnything's Apache weights give metric scale [read: [MapAnything](https://github.com/facebookresearch/map-anything)].
  - MoGe-2 is MIT and gives single-image metric depth with about 4 to 6% point error on indoor benchmarks [read: [MoGe](https://github.com/microsoft/MoGe), [paper](https://arxiv.org/html/2507.02546)].

**How accurate is fixture placement from 3 to 6 photos?** No benchmark measures this exact task. My estimate from the numbers above [inferred]:

- A vision model alone names the big fixtures and the wall each is on correctly most of the time, roughly 70 to 85%. Room size is off by 25 to 40%, and position along a wall by 0.5 to 1 m. Use it to fill the drag editor with a first guess, never as a measurement.
- A reconstruction model fails to join the views in roughly a third to a half of jobs when the photos share little. When it succeeds, scaling from a known object such as a 2.03 m door or a 1.52 m tub gets fixtures to about 15 to 30 cm. That needs a GPU service and a commercial-weights model, which is weeks of work.

**On site.** Nothing for the vision route. For reconstruction, a planned capture of 20 or more overlapping photos or a slow video, which is a scan without the LiDAR accuracy [inferred].

**Integration.** Vision suggestion: one API route that sends the line photos plus the room kind and size, asks for JSON in the layout record's shape, and validates it with the same schema. One to two days. The app has no Claude client yet [tested: no `anthropic` dependency in `api/` or `web/`].

**Failure modes.** Mirrors double fixtures. A close-up of a faucet says nothing about the wall. Model output looks confident when it is wrong. The customer must be told it is a guess.

## 4. 360 photos and walkthrough captures

**Matterport.**

- On 11 and 12 Oct 2026 Matterport dropped its Starter and Business plans. Professional is now priced by space count, from $90 a month on an annual plan for 10 spaces [read: [PricingSaaS tracker](https://pricingsaas.com/companies/matterport/diffs/2026W42), a third party; matterport.com/plans shows no prices].
- Add-ons: schematic floor plan $14.99 to $39.99, MatterPak with OBJ and point cloud $59 [read: [Matterport plans](https://matterport.com/plans)].
- The Model API reads and writes tags and labels. API and SDK access on Professional is sold separately, with no public price [read: Matterport plans; search: [developer docs](https://matterport.github.io/developer-docs/api/)].
- Structured layout, through Property Intelligence, is Enterprise only. It returns rooms, outlines made of wall edges with thickness, and openings typed `doorway` or generic `opening`. It never names windows and has no fixtures [read: [Property Intelligence](https://developers.matterport.com/api/property-intelligence/), [vector data](https://developers.matterport.com/api/property-intelligence/vector-data/)].
- Capture works on LiDAR and non-LiDAR iPhones and many Android phones, as well as on 360 cameras [search: [devices](https://matterport.com/en-gb/compatible-mobile-devices)]. Users report processing taking from an hour to overnight [search: [forum](https://wegetaroundnetwork.com/topic/337/whats-the-average-processing-time)]. The terms bar training AI on Matterport data commercially [search: [terms](https://matterport.com/de/terms-of-use)].
- Verdict: legal when the contractor or homeowner owns the capture, but fixtures never come out as data, and walls need Enterprise.

**Cheaper equivalents.**

- **Hover interiors** is the best fit found. It captures walls, doors, windows and cabinets from about 8 photos, needs no LiDAR, and returns in 3 hours or less [search: [Hover interiors](https://hover.to/interiors/), [App Store](https://apps.apple.com/us/app/hover-measure-design-quote/id942568673)]. Pricing:
  - Starter: $29 to $89 per project, PDF and ESX only.
  - Pro: $999 a year, adds JSON, DXF and DWG.
  - The API comes with every plan [read: [Hover pricing](https://hover.to/pricing); one listed Pro price of $9 looks wrong, check it]. There is a JSON measurements endpoint with an interior option [search: [Hover API](https://developers.hover.to/reference/get-json-measurements)]. The vendor's accuracy claims have not been tested independently.
- **iGUIDE**: CAD files priced per square foot, from CAD $0.032/ft², and no public API [read: [iGUIDE pricing](https://goiguide.com/pricing)].
- **DocuSketch**: sketches drawn by people, exported as ESX, packs from $379 a month [search: [DocuSketch](https://www.docusketch.com/pricing)].
- **Zillow 3D Home**: free, needs a 360 camera, and the floor plan comes out as a JPEG only [search: [Zillow](https://www.zillow.com/agents/expand-business-with-zillow-3d-home)].
- **RICOH360 Tours**: floor plan images [search: [Ricoh help](https://help.ricoh360.com/hc/articles/5645536549011)].
- **Kuula and CloudPano**: tours with schematic or unclear plan output [search: [comparison](https://www.skyebrowse.com/news/posts/kuula-vs-cloudpano)].

**Layout from a single 360 photo, open research.** HorizonNet, LED2-Net, LGT-Net and DOPNet have MIT code and reach 79 to 82% 3D IoU on MatterportLayout and 88 to 90% on ZInD. They output corners and walls only, with no doors, windows or fixtures [read: [DOPNet paper](https://arxiv.org/pdf/2303.00971v1), [HorizonNet](https://github.com/sunset1995/HorizonNet)]. The pretrained weights come from academic-only datasets: the ZInD data is "not licensed for commercial purposes" [read: [ZInD](https://github.com/zillow/zind)]. A product would need to retrain the weights.

**On site.** A 360 camera or phone walk-through, then hours of processing. **Integration.** Days to weeks, and it depends on a paid partner API. **Failure modes.** Image-only plans give no data, fixtures are missing from every structured output found, and the cost recurs.

## 5. Floor plan image upload: a listing plan or a hand sketch

**What it captures.** Walls, doors and windows, and fixtures only where the plan draws a symbol. Listing plans often draw a tub and toilet, and hand sketches rarely do [inferred].

**Parsers.**

- Polycam's digitizer is covered in realistic-3d.md.
- CubiCasa5K is CC BY-NC [read: [license](https://raw.githubusercontent.com/CubiCasa/CubiCasa5k/master/LICENSE)].
- Raster-to-Vector has MIT code but unshared training data [read: [repo](https://github.com/art-programmer/FloorplanTransformation)].
- RasterScan is priced on quote, with a Docker option [search: [RasterScan](https://rasterscan-automated-floor-plan-digitalization.hf.space/)].
- Archilogic has people convert plans: 5 free, then $329 per conversion [read: [Archilogic pricing](https://archilogic.com/pricing)].
- Vision models read plan text well but count doors and windows poorly, see section 3.

**On site.** Nothing, if the homeowner has a plan. A homeowner can get their own permit file, see section 6.

**Integration.** Click-to-trace is the dependable route. Show the image under the room sketch, have the contractor click the room's corners and enter one known length to set the scale, then drag openings and fixtures as in section 1. Two to three days on top of section 1 [inferred, matches realistic-3d.md].

**Failure modes.** Plans are not to scale, out of date after a remodel, or cover the whole floor when the job is one room. Wall thickness confuses automatic parsers. A plan copied from a listing is someone else's copyrighted drawing.

## 6. Public and listing sources: can any legally be used?

Plainly: **no, not as a source Chalkline collects. Only the homeowner's own copy, uploaded by them for their own job.**

- **Zillow, Redfin, Realtor.com.** Their terms forbid automated access and reuse, as covered in building-data.md. Photographers and MLSs own the photos and floor plans and enforce that ownership:
  - VHT v. Zillow [search: [Copyright Office summary](https://www.copyright.gov/fair-use/summaries/vhtinc-zillowgroup-9thcir2019.pdf)].
  - CoStar's suit over about 47,000 photos [search: [Fortune](https://fortune.com/2025/07/30/zillow-copyright-infringement-lawsuit-costar-1-billion/)].
  - Bright MLS, Maryland's MLS, treats plans as content that may not be reused [search: [RISMedia](https://www.rismedia.com/2026/06/04/bright-scared-ai-giants-legal-threats-future-collaboration-trust/)].
- **Licensed MLS feeds.** The RESO Web API does carry floor plans, as media of category "Floor Plan" [search: [RESO](https://dd.reso.org/DD2.0/Media/)]. Access needs each MLS's approval and a license [search: [Zillow Bridge](https://www.zillowgroup.com/developers/mls-broker-data)], and IDX display is limited to brokers who are MLS participants [search: [NAR IDX policy](https://www.nar.realtor/handbook-on-multiple-listing-policy/policies/policies-data/advertising-print-and-electronic-section-1-internet-data-exchange-idx-policy)]. A contractor tool is not a broker, and the photographer's copyright still applies.
- **County permit drawings.**
  - Prince George's County shows permit records online. Plans come through a Maryland Public Information Act request, with fees and a section about the architect of record [search: [DPIE MPIA](https://princegeorgescountymd.gov/departments-offices/permitting-inspections-and-enforcement/about-dpie/mpia-processing-dpie)].
  - Montgomery County lets the public review and copy permit documents under the MPIA, usually within 10 business days [search: [DPS records](https://montgomerycountymd.gov/DPS/Process/director/DPS-Records-Request.html)].
  - A 1984 Attorney General opinion treats filed construction drawings as public records [search: [69 Op. Att'y Gen. 231](https://ezel.ai/ag-opinions/md/1984-69-op-231-construction-drawings-public-records)].
  - Being open to inspection does not license copying. The drawings are copyrighted works under 17 U.S.C. 102(a)(5). Section 120 frees photos of a building seen from public view, not its plans [search: [17 U.S.C. 120](https://www.law.cornell.edu/uscode/text/17/120); copying risk is [memory], not legal advice].
  - The homeowner can request their own file and hand it to their contractor [memory]. That feeds option 5.
- **Datasets** such as ZInD, CubiCasa5K and Matterport3D are academic or non-commercial only. They are fine for a private experiment and not for a shipped model.

## How the chosen build fits the existing room code

The aim: one stored layout record that the drag editor writes and a scan import writes, drawn by the builders that exist today.

**Data.** Add an optional layout to a room. On the web, in `web/src/buildings/schemas.ts`:

```ts
type FixtureName = 'tub' | 'toilet' | 'vanity' | 'mirror' | 'sink' | 'range' | 'fridge' | 'dishwasher' | 'counter run' | 'sofa' | 'bed' | 'nightstand' | 'closet' | 'television'
type PlacedFixture = { name: FixtureName; side: RoomWallSide; span: [number, number] }
type RoomLayout = { openings: RoomOpening[]; fixtures: PlacedFixture[]; source: 'contractor' | 'scan' }
type Room = { /* existing fields */ layout: RoomLayout | null }
```

On the API, add a nullable `layout` JSON column to `Room` in `api/app/projects/models.py`, a field on `RoomCreate` and `RoomRead` in `schemas.py`, a route to update one room's layout, and the shape in `docs/contract.md`. A room with no layout behaves exactly as today.

**Drawing.**

- `roomOpenings(room)` in `room.ts` returns `room.layout.openings` when there is a layout, and the rules otherwise. Walls, cut-outs and `keepClear` follow without change.
- `furnish(room)` in `furnishings/furnish.ts` maps each `PlacedFixture` to its builder, using `wallFrame(room, side)` and the span. That means exporting the per-kind builders, which are private today, as a table, for example `BATHROOM_PARTS = { tub, toilet, vanity, mirror }` from `bathroom.ts`.
- Kitchen counters become a `counter run` record. `baseCabinets` and `counter` in `kitchen.ts` already draw from a `Run`, which is a wall, a span and its open stretches.
- A room with a layout skips `inStandardPosition` and its turning, because the stored sides are already the real ones.

**Editing, the hackathon step 1.** In the room view, a fixture or opening the contractor drags snaps to the nearest wall. `freeSpans` refuses overlaps. The first drag copies the typical layout into a stored one, so nothing jumps. Label the room "Placed by your contractor" or "From a scan" from `source`, so the customer knows how far to trust it. That ties into the trust work in scope-and-trust.md.

**Scan import, the hackathon step 2.** A pure function in a new `web/src/buildings/roomScan.ts` turns a `USDLoader` group into a room size plus a `RoomLayout`:

1. Collect the walls under `Arch_grp`. Take the longest wall's direction as the room's east-west axis and turn everything to line up with it.
2. Set width, depth and height from the walls' bounding box. Give each wall a side from its outward normal.
3. A `Door` or `Window` under a wall takes that wall's side. Its center along the wall, its bottom, its width and its height come from its box.
4. Map each `Object_grp` child by name prefix, as in the table below. Its side is the nearest wall to the back of its box, and its span is the box projected onto that wall.
5. An object that touches no wall, such as a table or chair, is left out for now and reported to the contractor.

| RoomPlan category | Chalkline fixture |
|---|---|
| Bathtub | tub |
| Toilet | toilet |
| Sink | vanity in a bathroom, sink in a kitchen |
| Storage | counter run in a kitchen, closet in a bedroom |
| Refrigerator | fridge |
| Stove, Oven | range |
| Dishwasher | dishwasher |
| Bed, Sofa, Television | bed, sofa, television |
| Chair, Table, Fireplace, Stairs, WasherDryer | none yet; list them for the contractor |

`AddRoomDialog` in `web/src/projects/` gets a "From a scan" choice that fills width, depth, height and kind from the file and keeps today's floor and spot picker, because a scan does not say where the room sits in the house. It reaches the parser only through `web/src/buildings/index.ts`, which the import rule in `scripts/check` requires. Test the parser with a small USDA file in the repo, as in the tested step above, plus the one real scan once it exists.

**What this does not cover.** Rooms that are not rectangles, sloped ceilings, and freestanding furniture. Polygon walls are the longer-term change. `roomWalls` and `wallFrame` take four named sides today, so moving to a list of walls touches `room.ts`, `RoomModel.tsx`, the camera's hidden-surface logic and every builder's wall choices. That is a redesign, not an addition.

## What I could not determine

- Whether this repo's `USDLoader` reads a real RoomPlan USDC file end to end. Only a hand-written USDA file was tested.
- Whether Polycam, magicplan or Room(Scan) USDZ exports keep RoomPlan's node names.
- The exact JSON layout of `simd_float4x4` in an encoded `CapturedRoom`. I expect 16 floats in column-major order [memory].
- Matterport's current prices from Matterport itself, and the price of its API on Professional.
- Hover's real interior accuracy and its correct Pro per-project price.
- Fixture placement accuracy from 3 to 6 real scope photos. The estimate above is a judgement, not a measurement.
