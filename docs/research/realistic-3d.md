# Realistic 3D for Chalkline: exterior and interior options

Researched 2026-12-05. No account, key or download was used, so nothing here is "tested" in the strict sense. Every claim carries one of three tags: [read] means read on the source page, [search] means from a search summary only, [inferred] means my reasoning from read facts. The fetch tool returns a model summary of each page, so quotes are paraphrases.

## Summary

No public source shows the inside of a private building, so the interior must come from the customer's phone, from a floor plan, or from a procedural model. The exterior can come from existing data.

- Best exterior in one day: Google Photorealistic 3D Tiles in three.js with `3d-tiles-renderer`, with the Google auth plugin and the reorientation plugin. The tiles are a photogrammetry mesh that Google says is not survey grade and is soft at pedestrian scale, so a single house looks like a recognizable but melted shape. Pins land on the mesh through a normal raycast [inferred, no official sample does it]. The demo needs internet and a billed Google key, and Google forbids offline use and caching.
- Best interior in one day: a parametric room built in three.js from a short wizard (room sizes, door and window positions), lit with an HDRI, PBR textures from Poly Haven (CC0), baked-look shadows and ambient occlusion. It is honest to demo if labeled "sketched from your measurements". Second choice if a teammate has a LiDAR iPhone Pro: Apple RoomPlan scan to USDZ, converted to GLB, loaded as a mesh with exact wall surfaces to pin to. That needs a small native iOS app, which is more than one day for two people unless an existing scanner app exports USDZ (Polycam Basic at $150 per year exports meshes [read]).
- Best with a month of work: capture the customer's own interior and exterior as Gaussian splats (Scaniverse or Polycam on a phone), and add a RoomPlan or Polycam mesh for exact pin surfaces. View the splat with Spark (MIT, three.js native, raycast API) and keep the invisible RoomPlan mesh as the pinning proxy. Use Google tiles only as the context ring around the property.

The three findings that most change the build are at the end of this file.

## Comparison table

| Option | User does | Output | Time to model | Cost | Output license | Precise pin | Offline laptop demo |
|---|---|---|---|---|---|---|---|
| Google 3D Tiles + 3d-tiles-renderer | Types an address | Streamed textured mesh, exterior only | Seconds to stream | Billed key, Enterprise SKU, rates not published on pages I read | Google terms, attribution required, no caching or offline | Yes by raycast on mesh [inferred], but mesh is soft | No, needs network and key |
| Apple RoomPlan | Walks rooms with LiDAR iPhone or iPad | USDZ, parametric walls, doors, windows, furniture boxes | Minutes per room | Free API, needs native app | Your own data | Yes, planar walls with real dimensions | Yes after export |
| Apple Object Capture | Photos on a Mac | Textured mesh | Not stated on source | Free API | Own data | Yes on mesh | Yes, but built for objects, not buildings [search] |
| Polycam | Scans with phone | Mesh (GLB etc), splat on Basic, floor plans on Business | Cloud processing | Free (limited, GLTF), Basic $150 per year, Business $300 per user per year | Own data | Yes on mesh, approximate on splat | Yes after export |
| Scaniverse | Scans with phone | Splat (SPZ, PLY), mesh (GLB, USDZ) | Not stated | Pricing not stated on page | Own data | Splat approximate, mesh exact | Yes after export |
| Luma capture | Scans with phone | Splat as zipped PLY | Cloud | Not confirmed | Own data | As splat | Yes, but app status unclear |
| KIRI Engine | Scans with phone | Mesh with PBR, splat with mesh export | Minutes | Free download, limits not stated | Not stated | Yes on mesh | Yes after export |
| Matterport | Scans with phone, 360 camera or Pro cam | Hosted tour, OBJ and E57 exports on Professional | Cloud | Free plan 1 space, Professional paid, exports extra | Matterport terms | Via SDK, or OBJ in three.js | Embed needs network, OBJ is local |
| Zillow 3D Home | Phone capture in the app | Not determined | Not determined | Not determined | Not determined | Not determined | Not determined |
| Spark splat viewer | none | Renders splats in three.js | Load time depends on file | MIT | n/a | Raycast API exists, noisy | Yes |
| Meshy API | Uploads photo | GLB, OBJ, FBX, USDZ, STL | 75 s to 4 min | Paid plan from $20 per month for API, 20 to 35 credits per model | Paid plans own outputs, free plan CC BY 4.0 | On generated mesh, but invented geometry | No, cloud |
| Tripo API | Uploads photo | GLB, FBX, OBJ, USDZ | Seconds to minutes | From $0.20 to $0.30 per image-to-3D | Not stated on page | On generated mesh | No, cloud |
| Hunyuan3D 2.1 | Photo | Textured mesh | Not stated | Free weights, 29 GB VRAM | Excludes EU, UK, South Korea | On generated mesh | Needs a big GPU |
| TRELLIS | Photo | GLB, Gaussians | Not stated | MIT, 16 GB NVIDIA GPU, Linux | MIT | On generated mesh | Needs NVIDIA Linux |
| Stable Fast 3D | One object image | UV mesh | Under 1 s | Free under $1M revenue | Community License | On generated mesh | Needs GPU |
| OpenAI 3D | none current found | Point-E 2022, Shap-E 2023 only | n/a | n/a | n/a | n/a | n/a |
| Floor plan to 3D | Uploads a plan image | Extruded walls | Under 2 min on Polycam | Polycam tiers, open tools free | Tool dependent | Walls yes, no texture truth | Open tools yes |
| Procedural + PBR | Types dimensions | Your own scene | Hours | Free | Your own | Exact | Yes |

## 1. Exterior from Google Photorealistic 3D Tiles

What the user does: gives an address. You geocode it to lat and lon.

What comes out: a 3D mesh textured with high-resolution imagery, streamed as 3D Tiles. Source: https://developers.google.com/maps/documentation/tile/3d-tiles [read].

Library and API [read, from the repo source and docs]:
- Package `3d-tiles-renderer`, install with `npm install 3d-tiles-renderer --save`, Apache 2.0 license. https://github.com/NASA-AMMOS/3DTilesRendererJS
- `GoogleCloudAuthPlugin` options: `apiToken` (required), `sessionOptions`, `autoRefreshToken` (default false), `logoUrl`, `useRecommendedSettings` (default true, sets `tiles.errorTarget = 20`). If `rootURL` is unset it uses `https://tile.googleapis.com/v1/3dtiles/root.json`. https://raw.githubusercontent.com/NASA-AMMOS/3DTilesRendererJS/master/src/core/plugins/GoogleCloudAuthPlugin.js
- The plugin collects each visible tile's `metadata.asset.copyright` through `GoogleAttributionsManager` and returns it from `tiles.getAttributions()`. Same file.
- `ReorientationPlugin` options: `lat`, `lon` in radians, `height` in metres, `recenter` default true, `azimuth`, `elevation`, `roll`. The method `transformLatLonHeightToOrigin(lat, lon, height, azimuth, elevation, roll)` centers the tileset so those coordinates sit at the origin, with X facing west and Z facing north. https://raw.githubusercontent.com/NASA-AMMOS/3DTilesRendererJS/master/src/three/plugins/API.md
- The usage loop is `tilesRenderer.setCamera(camera)` then `tilesRenderer.update()` each frame, and `setResolutionFromRenderer(camera, renderer)`. https://raw.githubusercontent.com/NASA-AMMOS/3DTilesRendererJS/master/USAGE.md and the example source.
- Caveat on the API surface: the official Google demos (`googleMapsAerial.js`, `googleMapsExample.js`) load the same Google data through Cesium ion (`CesiumIonAuthPlugin`, asset 2275207), not `GoogleCloudAuthPlugin`. The demo page says "Google Cloud or Cesium Ion API token required." So a direct Google key path has no official sample [read]. Cesium ion is a fallback path with its own account and terms, which I did not evaluate.
- Cache limits are hard caps: when `LRUCache` reaches `maxSize` or `maxBytesSize`, no new tiles load. https://github.com/NASA-AMMOS/3DTilesRendererJS [read].
- Plugin imports in the demo come from `3d-tiles-renderer/plugins`, with extras such as `TilesFadePlugin`, `UpdateOnChangePlugin`, `TileCompressionPlugin`, `GLTFExtensionsPlugin` with `DRACOLoader` [read].

Raycasting: no official example performs an intersection against the tiles. The Aerial demo only constructs a `Raycaster` with `firstHitOnly = true`, and USAGE.md shows `raycaster.intersectObject(scene, true)` for batch ids [read]. Tiles load as three.js meshes inside `tiles.group`, so a standard `Raycaster.intersectObject(tiles.group, true)` should return a point and face normal [inferred, untested]. Pin as a world position, then convert to lat, lon, height with `WGS84_ELLIPSOID.getPositionToCartographic` (used in the demo) so the pin survives a reload [read]. Not every tile is loaded at every moment, so a pin placed while a coarse tile shows can sit off the finer surface later. Store the camera-free lat, lon, height, not the tile.

Attribution and policy, https://developers.google.com/maps/documentation/tile/policies [read]:
- Show the Google Maps logo (or the text "Google Maps" where space is limited) and all data attributions, aggregated and sorted in one line, usually bottom right. Do not obscure them.
- No pre-fetching, indexing, storing or caching beyond what the agreement allows, and offline uses are restricted.
- Map Tiles is for visualization only. No image analysis, object detection, or building 3D or terrain models from it. You may overlay your own 3D objects if they are not derived from the tiles.
- Renderer must support copyright attribution. A root request supports at least three hours of tile requests, and the EEA has reduced content from 8 July 2025. https://developers.google.com/maps/documentation/tile/3d-tiles [read]
- Quotas: 10,000 root tileset queries per day per project, unlimited tile requests, 12,000 queries per minute for the renderer. https://developers.google.com/maps/documentation/tile/usage-and-billing [read]. The SKU is Enterprise category, and no rates or free cap were on the pages I read. The pricing page lists it only under Enterprise "Custom discounts" [read]. A billing account is required [read].

Quality at close range: Google's own FAQ says the mesh comes from flat imagery and is less precise at pedestrian scale, with "parked cars or awnings melted into the mesh", and that it is not survey grade. https://mapsplatform.google.com/resources/blog/commonly-asked-questions-about-our-recently-launched-photorealistic-3d-tiles/ [read]. A Cesium staff reply says one level of detail is not included in the tiles compared with Google Earth. https://community.cesium.com/t/google-tiles-in-cesium-less-detailed-than-google-earth/26721 [read]. I found no official image of a single house at close range, so I cannot show one. Expect a recognizable roof, walls and trees with soft edges, smeared textures on facades, and no visible interior [inferred].

Fit for Chalkline: exterior pins like "replace this roof section" work at the roof level. Pins on a window or a door are imprecise. Local demo: not possible offline, and a caching workaround breaks policy.

## 2. Capture from the user's own phone

### Apple RoomPlan
- Uses the camera and LiDAR scanner on iPhone and iPad. Outputs USD or USDZ. Gives dimensions of walls and cabinets and detected furniture types. https://developer.apple.com/augmented-reality/roomplan/ [read]
- Multi-room: `StructureBuilder` merges `CapturedRoom` objects into a `CapturedStructure` (WWDC23 session 10192, https://developer.apple.com/videos/play/wwdc2023/10192/) [search].
- A developer forum reply says USDZ export is one way, with no API to load USDZ back, and the USDZ is a mesh while the structured primitives stay in `CapturedStructure` JSON. https://developer.apple.com/forums/thread/831648 [search].
- iOS minimum version: not confirmed on any page I could read. The Apple docs pages render with JavaScript and returned only titles. Treat "iOS 16 or later" as from memory.
- A web app cannot accept the scan directly. A native step (small iOS app or an existing app that exports USDZ) must produce a file, then you convert USDZ to GLB (Blender or `usd` tools) for three.js. Newer three.js also loads USDZ through `USDZLoader` [inferred, not read this session].
- Pin precision: walls are planar surfaces with real metric size, the best pinning surface of any option. Look: flat gray boxes with no photographic texture. Honest to demo as "measured shell", not "your home".
- Time to wire up in one day: low only if a LiDAR iPhone Pro exists and you use a pre-made scan. Building the capture app is not a one-day job for two people who do not know Swift [inferred].

### Apple Object Capture
- Photogrammetry on a Mac. The documentation page returned only a title, so devices, outputs and size limits are unconfirmed. It is designed for objects, and a building is out of its intended scope [search, from general knowledge]. Skip.

### Polycam
- Captures rooms, buildings, objects and outdoor areas, generates floor plans, exports 17 or more formats, shareable link. https://poly.cam/ [read]. Claims about plus or minus 0.5 inch accuracy on standard interiors are the vendor's own [read].
- Plans, https://poly.cam/pricing [read]: Free $0 with GLTF export and limited captures. Basic $150 per year or $30 per month: Gaussian splats and 6 mesh export formats. Business $300 per user per year: floor plans and point clouds. Enterprise $1,200 per year per user, with a content API.
- Floor plan digitizer turns a floor plan image (JPG, PNG, PDF) into 2D and 3D, exports DWG, DXF, PDF, image. Free covers one plan, view only. https://poly.cam/tools/floor-plan-digitizer [read]
- Whether the exported GLB can be loaded into three.js: GLTF is stated for the free plan [read]. A GLB from a LiDAR scan has a photo texture and rough geometry.

### Scaniverse
- Redirects to Niantic Spatial Capture. Splats export as SPZ (about 90 percent smaller than PLY, per the page) or PLY. Meshes export as GLB or USDZ. Web, iOS and Android. https://www.nianticspatial.com/products/capture [read]. Pricing and LiDAR use were not stated.
- SPZ is read by Spark [read, below].

### Luma
- The Interactive Scenes page I fetched does not describe capture. A secondary blog says the Luma 3D Capture app is no longer in development and exports a splat as zipped PLY. https://thepostflow.com/post-production/visual-effects-vfx/luma-ai-gaussian-splatting/ [search]. App status unconfirmed. Do not build on it.

### KIRI Engine
- Photo scan (photogrammetry) and 3D Gaussian Splatting, mesh export from splats, quad mesh with PBR, iOS, Android and web, LiDAR scan on LiDAR iOS devices for floor plans. Formats and free limits not stated. https://www.kiriengine.app/ [read]

### Matterport
- Free plan: 1 active space, 2 users. Professional plan has floor plan, CAD, BIM, E57, XYZ, OBJ exports at additional charge. Smartphone capture on iOS and Android, plus 360 cameras and Pro2 or Pro3. https://matterport.com/plans?lang=en [read]. The Professional dollar price was not on the page.
- SDK: embeds control the Showcase from a web app, and the SDK Bundle gives "direct access to the 3D engine, renderer, scene graph". The page does not mention tags or three.js integration. https://matterport.github.io/showcase-sdk/ [read]. Use OBJ export to bring the mesh into your own three.js scene, which keeps your pins under your control but costs the export fee.
- Matterport requires the user to have an account and does not run offline when embedded [inferred].

### Zillow 3D Home
- The Zillow page returned HTTP 403 for automated fetch. I could not read capture, export or terms. Not determined. Do not plan around it.

### Gaussian splats in the browser
- Spark (World Labs): three.js renderer, MIT license. Loads `.ply` (incl. compressed), `.splat`, `.ksplat`, `.spz`, `.sog`, `.zip`, `.rad`. `npm install @sparkjsdev/spark`. The README example runs with three.js 0.180.0 and claims to run fast on low-powered mobile and 98 percent or more WebGL2 devices. https://github.com/sparkjsdev/spark [read]. It requires three.js r180 or later [search].
- Raycasting in Spark: `SplatMesh.raycast` follows the standard `THREE.Raycaster` API and fills `distance`, `point`, `object`. It uses a WebAssembly ray-splat test that iterates all points. `raycastable` defaults true, `minRaycastOpacity` defaults 0.2. For millions of splats the call has a noticeable delay and should not be called every frame. https://sparkjs.dev/docs/splat-mesh/ [read]. A community report says hits can land on splats that float in the air (discussed for PlayCanvas, not Spark) [search]. So pins on a splat are "approximate to a floating-fuzz surface". For a click-to-pin action (not per frame) this is acceptable.
- Spark docs list "Spark Level-of-Detail" pages that I could not fetch, so LOD behavior and mobile splat budgets are not confirmed.
- mkkellogg GaussianSplats3D: README says no longer in active development and recommends Spark. MIT. `.ply`, `.splat`, `.ksplat`. No raycast API documented, only a mesh cursor. Mobile performance sub-optimal. https://github.com/mkkellogg/GaussianSplats3D [read]. Do not pick it.
- three.js now has an addon `GaussianSplat` with a `raycast` method, but it needs `WebGPURenderer` and does not support `WebGLRenderer`. https://threejs.org/docs/pages/GaussianSplat.html [read]. 3d-tiles-renderer's three.js compatibility with that setup was not determined.
- File sizes and load times: only SPZ (about 90 percent smaller than PLY, per Niantic) is documented in what I read. I found no first-party figure for a house or a room, so I cannot give megabytes or seconds. A typical scan is tens to hundreds of MB as PLY [inferred, not sourced]. The 20 MB download limit prevented me from testing a sample.
- Splat limits for Chalkline: no true surfaces, glossy or textureless walls reconstruct badly, and the customer must walk the property well. Splats are honest to demo as "this is your house" because they are real captures.
- World Labs Marble generates a 3D world from one image or a text prompt and exports splats or meshes. Splat PLY export through the API is free, HQ mesh export is 3,500 credits ($2.80). Free plan cannot export. https://docs.worldlabs.ai/api/pricing.md [search, third party summary of dated pricing]. It invents unseen areas, so it is not an honest "your building" model.

## 3. Generating a model from photos

### Meshy
- API image-to-3D: input `image_url` (public URL or base64) up to 20 MB, JPG, JPEG, PNG or WebP. Parameters include `ai_model` (`latest` is Meshy 7.5), `topology`, `target_polycount` (remesh up to 300,000), `should_texture`, `enable_pbr`, `texture_resolution` 2k, 4k, 8k. Output formats `glb`, `obj`, `fbx`, `stl`, `usdz`, `3mf`. https://docs.meshy.ai/en/api/image-to-3d [read]
- Time (median, September 2026), meshy-7.1: 75 s mesh only, 2 min with 2K textures, 3.5 min with 8K; meshy-6: 90 s, 3 min, 4 min. PBR adds 30 to 60 s. https://docs.meshy.ai/en/api/task-lifecycle [read]
- Credits per task: 20 mesh only, 30 with 2K or 4K textures, 35 with 8K for meshy-7.5, 7.1 and 6. https://docs.meshy.ai/en/api/pricing [read]
- Plans: Free $0 with 100 credits per month and no API access. Pro $20 per month with 1,000 credits. Premium $40 with 3,000. Ultra $100 with 8,000. https://www.meshy.ai/pricing [read]. So a Pro plan buys about 33 textured models a month.
- License: free plan outputs are CC BY 4.0 (credit Meshy). Paid plans say the user owns assets. Same page [read].
- Codex plugin: Meshy is in the ChatGPT (Codex) plugin directory. Skills are Meshy 3D Generation (text, image, multi-image to 3D, texturing, remesh, UV, rigging) and Meshy 3D Printing. Output goes to `./meshy_output`. Installing is free, generation needs a paid Meshy plan. Needs Codex desktop or CLI and Node 22.12 or later. Sign-in is by browser one-time code. https://docs.meshy.ai/en/webapp/plugins/codex/introduction [read]. It is a dev-time helper for making assets in Codex, not something the web app calls at run time. For the app, call the REST API.
- Quality on buildings: no first-party statement. Image-to-3D models are trained on objects. From one house photo you get a single closed shell: the visible facade is plausible, the back and sides are invented, windows and doors are texture painted on, and interior is absent or solid [inferred]. Scale is arbitrary. Do not present it as the customer's house.

### Tripo
- API: text, image and multi-view to 3D, texturing, retopology, rigging. Outputs GLB, FBX, OBJ, USDZ. Pricing is in USD: image-to-3D $0.20 to $0.30, texturing $0.10 to $0.30, retopology $0.10 to $0.40. Time is only described as "seconds" for text. License of outputs not stated. https://developers.tripo3d.ai/ [read]. Cheapest per model of the cloud options.

### Hunyuan3D 2.1 (Tencent)
- Image to textured mesh with a PBR texture model. VRAM: 10 GB shape, 21 GB texture, 29 GB both. Says it supports macOS, Windows, Linux. https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1 [read]
- License: Tencent Hunyuan 3D 2.1 Community License. It does not apply in the EU, UK or South Korea, and products above 1 million monthly active users need a separate Tencent license. https://raw.githubusercontent.com/Tencent-Hunyuan/Hunyuan3D-2.1/main/LICENSE [read]. Fine for a hackathon on a US campus, a blocker for a product sold in the EU.

### TRELLIS (Microsoft)
- Text or image to 3D. Outputs radiance fields, Gaussians and meshes (GLB and PLY in the example). MIT, with some submodules under their own licenses. NVIDIA GPU with 16 GB or more required, tested on Linux only. https://github.com/microsoft/TRELLIS [read]. Not a laptop demo on a Mac.

### Stability AI
- Stable Fast 3D: single image to textured UV mesh in under one second per the page, trained on object renders, 512 x 512 input. Community License is free for organizations with USD 1M or less annual revenue. https://huggingface.co/stabilityai/stable-fast-3d [read]; https://stability.ai/stable-3d [read]. Object only, so a house comes out as a small crude prop.

### OpenAI
- I found only Point-E (December 2022) and Shap-E (May 2023), both open source, with quality behind industry competitors. No newer OpenAI 3D model was found. https://openai.com/index/point-e/ and https://huggingface.co/openai/shap-e [search]. Not useful.

Honesty note for this whole section: a one-photo model invents the geometry it cannot see. If the demo uses one, label it "AI concept".

## 4. Floor plans to 3D

- Polycam Floor Plan Digitizer: detects walls, doors, windows and dimensions from JPG, PNG or PDF. Output is an editable 2D plan and 3D view, with DWG, DXF, PDF or image export. Under 2 minutes. Accuracy depends on image quality, and you calibrate by entering one wall length. Free covers one plan, view only. https://poly.cam/tools/floor-plan-digitizer [read]. The 3D view itself is not stated as exportable to GLB, so a three.js flow likely starts from DXF [inferred].
- FloorplanToBlender3d (grebtsew): image to Blender model using OpenCV. GPL-3.0. Needs Blender 2.93 or later and Python 3.8. Floor plan images must be fairly small. Scale handling is not explained. https://github.com/grebtsew/FloorplanToBlender3d [read]. GPL is a problem if bundled in a closed product. Fine as a build-time script.
- Research code (floorplantransformation, Lua/Torch with CUDA and Gurobi) is hard to set up [search]. Skip.
- Fastest and most controllable in one day: skip image parsing. Ask for room dimensions and door and window positions, extrude walls in three.js yourself. Offer "trace over the plan image" where the user clicks wall corners on the uploaded plan and enters one known length. This is inferred design, not a sourced tool.

Public floor plan sources and terms:
- CubiCasa5k: 5,000 plans, 5.5 GB, CC BY-NC-SA 4.0, so non-commercial. https://zenodo.org/records/2613548 [read]. Too large to download here and it is training data, not plans of the customer's building.
- Structured3D: non-commercial use only, no redistribution. https://huggingface.co/datasets/3dlg-hcvc/structured3d-arch [search].
- RPLAN and ResPlan: license not found [search]. ResPlan is sourced from real estate listings, which suggests copyright issues [search].
- Real-estate listing floor plans (Zillow, Redfin): not checked, and terms generally prohibit scraping [inferred, unverified]. The customer's own plan, uploaded by them, is the clean source. Public datasets matter only for demo sample content and testing.

## 5. Making a procedural model look real in three.js

Sourced items:
- `GTAOPass` (WebGL `EffectComposer`): better quality than `SSAOPass` and more expensive. Lowering `width` and `height`, `setSceneClipBox`, and reusing a depth and normal buffer via `setGBuffer` reduce cost. https://threejs.org/docs/pages/GTAOPass.html [read]
- `GTAONode` (TSL, WebGPU path): `resolutionScale` 0.5 suggested for most scenes, `samples` changes trigger recompiles, and the distance parameters were deprecated in r186. https://threejs.org/docs/pages/GTAONode.html [read, with the fetch summary noting the WebGPU requirement is an inference]. Both are in 3d-tiles-renderer-compatible three.js, but combining AO with streamed tiles was not verified.
- Free CC0 textures, HDRIs and models: Poly Haven, commercial use allowed, no attribution required. https://polyhaven.com/license [read]

Standard techniques [from my knowledge of three.js, not fetched this session, so verify before use]:
- `MeshStandardMaterial` or `MeshPhysicalMaterial` with albedo, normal, roughness and AO maps, in sRGB for color maps and linear for data maps.
- HDRI environment lighting through `PMREMGenerator` as `scene.environment`, plus one directional light with `PCFSoftShadowMap` or `VSMShadowMap`.
- Tone mapping with `ACESFilmicToneMapping` (or AgX) and a correct output color space.
- Baked lightmaps or baked AO for static rooms: highest realism per frame cost.
- Post: GTAO or SSAO, a light bloom, and FXAA or SMAA. Skip depth of field and SSR on phones.
- Cost: shadows and GTAO are the heavy items. On a phone, drop AO, use a single 1024 or 2048 shadow map, cap pixel ratio at 2 or lower. I have no measured numbers, and none from a first party. Measure on the target devices.

Pinning: exact, because you own the geometry. Local demo: fully offline.

Honest framing: a good procedural interior looks like a clean architectural render. It does not look like the customer's house, so label it "layout from your measurements".

## What I could not determine

- Zillow 3D Home capture, outputs and terms (page blocked with 403).
- Apple RoomPlan minimum iOS version and exact device list (Apple pages did not render for the fetch tool). Object Capture details.
- Google 3D Tiles dollar price per root request, and whether a free monthly cap applies. The Enterprise listing shows no rates.
- Whether `intersectObject(tiles.group, true)` works well against streamed tiles. No official sample raycasts, and I did not run code.
- Whether the raw Google key works with `GoogleCloudAuthPlugin` against current API without a session token. The plugin source supports it, but I did not run it.
- Real file sizes and load times for a house or room splat, Spark's LOD behavior and mobile splat budget.
- Meshy and Tripo quality on buildings, and Tripo output license. No first-party claim found.
- Polycam GLB scan quality and whether the Polycam floor plan 3D view exports to a three.js format.
- Luma capture app status, KIRI pricing and formats, Scaniverse pricing, Matterport Professional dollar price.
- Licenses of RPLAN and ResPlan.
- Whether `3d-tiles-renderer` works with three.js `WebGPURenderer` and the native `GaussianSplat`.

## Three findings that most change the build

1. Google tiles cannot run offline and cannot be cached, and a house is a soft mesh. The exterior demo needs internet, a billed key and the logo and attribution line on screen. Pins on windows and doors will be loose. Design pins so the exterior carries area scopes (roof, siding, gutter, yard) and the interior carries the precise ones.
2. Interior precision comes from a LiDAR scan or from your own geometry, not from a photo model. RoomPlan gives metric planar walls and exports USDZ, but it needs a native iOS capture step. A pasted photo into Meshy or Tripo invents the unseen sides and has no interior. Build the scope-pin data model around a surface with a normal and a world position, so the surface can be swapped between a parametric room, a RoomPlan mesh and a splat proxy.
3. Splats look real but have fuzzy surfaces. Spark is the maintained three.js viewer, supports raycast, reads SPZ and PLY, and is MIT. Raycast is slow on millions of splats, so call it on click, not per frame, and pair the splat with an invisible mesh (RoomPlan or Polycam) for exact pinning. The old mkkellogg viewer is end of life.
