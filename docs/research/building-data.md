# Chalkline: building data sources for an address

Research date: 5 Dec 2026. Test addresses: 7400 Baltimore Ave, College Park, MD (commercial, Bank of America and Raising Cane's on the same lot) and 4602 Hartwick Rd, College Park, MD 20740 (residential).

Evidence labels: **[page]** read on the source page, **[tested]** tested by request, **[search]** from a search summary only. No accounts, keys or terms were used or accepted. Nothing over 20 MB was downloaded.

## Summary (ranked)

**(a) Coordinates from an address**
1. US Census geocoder, free, no key, tested on both addresses. Best free first step.
2. Maryland SDAT dataset lat/lon (parcel point, tested), and Prince George's County address points (tested). Both are good cross-checks and are local only.
3. Nominatim, tested, but 1 request per second, no autocomplete, heavy use forbidden. Fine for a hackathon, not for production.
4. Google Geocoding (needs a key, 10,000 free per month, but Google forbids caching results beyond the permitted window and forbids storing them outside a Google map).

**(b) Footprint**
1. Overture Maps buildings, queried with a bounding box from S3 parquet (tested, about 26 s cold with DuckDB). Merges OSM, Microsoft, Esri and Google footprints, ODbL. Best nationwide source.
2. Nominatim polygon for one address (tested, instant) when the building has an address in OSM. Same ODbL data.
3. OSM via Overpass (tested, works on the main server on a retry, fragile).
4. Microsoft Global ML Building Footprints (CDLA Permissive 2.0 per its repo, no height guarantee, bulk files only).
5. County or state footprint layers: not found in a usable form (see "Could not determine").

**(c) Height, stories, roof shape**
1. Overture `height`, `num_floors`, `roof_shape` (tested). At 4602 Hartwick it gave height 5.4 to 9.3 m and `gabled` for the buildings nearby. At 7400 Baltimore it gave a height 4.0 m from Microsoft ML for the bank and 10.82 m with a `flat` roof for another building. Roof shape is only present where OSM volunteers tagged it.
2. SDAT style text such as "STRY 2 Story No Basement" for residential stories. The numeric stories field is "0" in the tested records, so do not trust it.
3. USGS 3DEP lidar gives real roof geometry, but only as 200 MB tiles. A one-address pipeline needs the EPT streaming index on AWS and PDAL or similar. Not a quick call (see section).
4. Google Solar API gives roof segment pitch, azimuth and height, but its terms limit use to solar energy work. Not usable for a general scope-of-work tool.

**(d) Facts (year built, living area, stories, exterior)**
1. Maryland SDAT real property dataset `ed4q-f8tm` on opendata.maryland.gov (tested). Free, public domain, SODA query by address. Gives year built, structure area, construction code (Brick, Frame), building style and grade. There is no separate exterior siding field beyond the construction code.
2. Prince George's County Property_Flattened ArcGIS layer (fields read, not queried). Same SDAT data, adds a polygon.
3. Zillow, Redfin and Realtor.com are not usable (terms forbid it).
4. Outside Maryland: the USACE National Structure Inventory gives a story count for any US building (tested). No free source gives a per-building year built for the whole country. See "Year built and floors outside Maryland".

**(e) Realistic imagery or a realistic mesh**
1. Google Photorealistic 3D Tiles through Map3DElement or CesiumJS. The only real textured mesh with national coverage. Needs a key, billed, 1,000 free root requests per month, and it must be shown only on a Google map with attribution. You cannot cache tiles, derive a model from them or extract a mesh. Whether you may draw your own pins on top is allowed in Map3DElement (markers, polygons, models) and in CesiumJS when your objects are not traced from the tiles. Not tested, needs a key.
2. USGS NAIP orthophoto (tested, public domain, 0.6 m). Top-down only, usable as a ground texture under an extruded footprint.
3. Extruded Overture or OSM footprint with a procedural roof. Fully free and legal, not realistic.
4. Street View Static API for a facade photo. Key needed, no caching, no derived models, no ML use.

**Best free route:** Census geocoder, then Overture footprint with height and roof shape, then SDAT for year built, area, stories and wall type, then NAIP as ground texture, rendered as an extruded building in three.js or Cesium. Every piece is open and cacheable. Attribution for OSM, Overture and Microsoft data is required, and the ODbL share-alike clause applies to a published derived database, not to your rendered view.

**Best realistic route:** The free route for the data and pinning model, plus Google Photorealistic 3D Tiles shown live in Map3DElement for the visual. Keep your scope pins anchored to coordinates and to the Overture footprint (not to Google geometry), because you may not store or derive anything from Google tiles. Budget about $6 per 1,000 root requests after the free 1,000, and expect to need Google's approval of the flow if it is a paid product.

## Table of sources

| Source | Gives | Key | Tested | Commercial use | Catch |
|---|---|---|---|---|---|
| US Census geocoder | Coordinates, TIGER range | No | Yes | Yes, public domain | Failed on a campus address, matches a street range, not the rooftop |
| Nominatim | Coordinates, one OSM polygon, tags | No | Yes | Light use only | 1 req/s, no autocomplete, may block apps |
| Overpass main server | OSM buildings in a radius | No | Yes, after a retry | Community use only | One connection failure, mirrors broken or empty |
| Overpass mirrors | Same | No | Yes | Varies | private.coffee gave a DB error, dresel, maprva and osm.ch returned empty |
| Overture Maps buildings | Footprint, height, floors, roof shape, sources | No | Yes | Yes, ODbL | Attribution plus share-alike, 26 s cold query unless you host it |
| Microsoft ML footprints | Footprint, some heights | No | No | Yes, CDLA Permissive 2.0 | Bulk files only, quality varies, no roof shape |
| USGS 3DEP and TNM | Bare-earth elevation, lidar tiles, DEM | No | Yes | Yes, public domain | EPQS is ground, not roof. Tiles are 200 to 400 MB |
| Maryland SDAT dataset ed4q-f8tm | Year built, area, style, construction, address | No | Yes | Yes, public domain | Zero-padded numbers, stories field is 0, owner names hidden |
| USACE National Structure Inventory | Story count, wall type, square footage, occupancy per building point | No | Yes | Yes, public domain | Year field is a tract median, many story counts are NSI's own estimates |
| PG County GIS | Address points, parcels with SDAT data | No | Partly | Check layer notes | Some layers ask for approval and acknowledgement |
| Google Photorealistic 3D Tiles | Textured 3D mesh | Yes | No | Yes, paid | No cache, no derived models, Google map only |
| Google Maps JS 3D | Same, with markers and polygons | Yes | No | Yes, paid | Uses v=beta in the docs, billing SKU unclear |
| Google Street View Static | Facade photo | Yes | No | Yes, paid | No cache, no modifications, 10,000 free |
| Google Aerial View | Pre-rendered flyover video | Yes | No | Yes, paid | Cannot download, store or cache the video |
| Google Solar API | Roof segments, pitch, area | Yes | No | Solar use only | Terms limit the use case |
| Cesium ion | Streams Google tiles and OSM Buildings | Yes (token) | No | Paid plans | Free tier is non-commercial |
| OSM Buildings (Cesium) | Extruded OSM buildings, estimated height | Yes (token) | No | Per ion terms | OSM data only, 3 m per level |
| Mapbox | Vector building layer, height | Yes | No | Real estate needs a commercial license | Terms bar some app categories |
| NAIP and Esri imagery | Aerial photo | No for USGS | USGS yes | NAIP yes. Esri unclear | Esri forbids tile harvesting |
| Zillow, Redfin, Realtor.com | Listings and photos | n/a | robots only | No | Terms forbid automated access and reuse |

## US Census geocoder

- Docs: https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html (not re-read for this file, request format taken from the live response) [tested].
- Request: `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=7400+Baltimore+Ave,+College+Park,+MD&benchmark=Public_AR_Current&format=json` [tested].
- Response, trimmed: `{"addressMatches":[{"coordinates":{"x":-76.938028645714,"y":38.980929557662},"matchedAddress":"7400 BALTIMORE AVE, COLLEGE PARK, MD, 20740","addressComponents":{"fromAddress":"7400","toAddress":"7420"}}]}` [tested].
- Second request, 4602 Hartwick Rd, College Park, MD 20740, returned x -76.93526853845, y 38.979078144548, matched range 4600 to 4604 [tested].
- Accuracy: the point is interpolated along the street range, not a rooftop. For Hartwick it is about 13 m south of the SDAT parcel point (38.979196) and the OSM building [tested by comparison].
- License and price: US government data, no key, no stated rate limit on the page I tested. I did not read a terms page. Mark the license as **not confirmed on the source page**.
- Catch: your note that it failed on a campus-style address stands. Use the county address points or SDAT as a second pass.

## OpenStreetMap Nominatim

- Policy: https://operations.osmfoundation.org/policies/nominatim/ [page]. Rules: absolute maximum 1 request per second, valid User-Agent or Referer, cache results, no autocomplete, heavy use prohibited, bulk geocoding discouraged, commercial apps may lose access, services that mainly geocode must run their own instance. Data is ODbL.
- Request: `https://nominatim.openstreetmap.org/search?q=7400+Baltimore+Ave,+College+Park,+MD&format=jsonv2&polygon_geojson=1&limit=1` with a custom User-Agent [tested].
- Response, trimmed: `osm_type way, osm_id 93686056, lat 38.9810019, lon -76.9381690, name "Raising Cane's", category amenity`, plus a 10-point GeoJSON polygon [tested]. It returned the restaurant, not the bank, because both share the number 7400.
- Second request for 4602 Hartwick Rd returned `osm_id 613050143`, category building, a 13-point polygon [tested].
- Catch: only addressed buildings return a polygon. The polygon carries no height. For a hosted product, use your own instance or a paid geocoder.

## Addresses the geocoders miss

Checked on 5 Dec 2026 to see whether a free, keyless source covers new construction better than Census and Nominatim. When neither pins an address, Chalkline now shows the USGS photo around the street or town they did find and builds from the building the contractor clicks. So a new source only shortens that path.

- Maryland multirole locator: `https://mdgeodata.md.gov/imap/rest/services/GeocodeServices/MD_MultiroleLocator/GeocodeServer/findAddressCandidates?SingleLine=7403+Dartmouth+Ave,+College+Park,+MD&outSR=4326&outFields=Addr_type,Score&f=json` returned, with no key, a `PointAddress` candidate at -76.930314, 38.979680 with score 100, within a few meters of the OSM building center, and a second `Parcel` candidate [tested]. The Census point for the same house is interpolated along the street.
- Its address points come from the county 911 address layers in `https://mdgeodata.md.gov/appdata/rest/services/Addressing/MD_Addressing/MapServer`, one layer per county, keyless [tested]. Prince George's County has 421,048 points and Howard 117,575, both with a `ProcessDate` as late as 08/19/2026 [tested]. Counties assign an address when a lot is permitted, before the house is built, so this layer should know new streets sooner than Census or OSM. I did not find a new-construction address to prove that.
- The older `geodata.md.gov/imap/.../MD_CompositeLocator` returned a maintenance page, and the same path on `mdgeodata.md.gov` returned 404 [tested].
- Verdict: free, keyless and clearly better in Maryland, where it gives a rooftop point instead of a street interpolation. It covers Maryland only. Not added in this change, because the geocoder chain is being changed in parallel work. It is the next source to add, between Census and Nominatim, for a Maryland address.
- National Address Database (USDOT): irregular releases, Release 18 with 84 million records, as bulk downloads and a feature service [search]. Coverage depends on which states contribute. The service path I tried returned "Invalid URL" [tested]. Not a live geocoder.
- OpenAddresses: bulk county and state address files, no hosted geocoding API [search, from memory of the project, not re-read]. Useful only through a self-hosted index such as Pelias.
- Photon (komoot): a geocoder over the same OSM data as Nominatim, so it misses the same new streets. Not tested.
- ArcGIS World Geocoding: `findAddressCandidates` requires a token from an ArcGIS account, with 20,000 free non-stored geocodes a month [search]. Not keyless.
- Picker photo: `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?bbox=...&bboxSR=4326&imageSR=4326&size=1024,1024&format=jpg&f=image` returned a JPEG in 1.3 s while the NAIP ImageServer timed out after 30 s for the same box [tested]. The cached basemap blurs below about 300 m across at 1024 pixels [tested by eye].

## OpenStreetMap Overpass and public mirrors

- Instance list and limits: https://wiki.openstreetmap.org/wiki/Overpass_API [page]. The main server (overpass-api.de) is for community use, discouraged for apps that only consume OSM data, commercial use generally not allowed, response times can be very long. Mirrors listed with no key: private.coffee (no rate limit, notify for large use), dresel.systems (4 parallel queries per IP), maprva.org, osm.ch. Paid: Geofabrik, Tracestrack, Overspan, Overpass.ch (free tier 10,000 requests per month).
- Query used: `[out:json][timeout:25];way(around:25,38.979196,-76.935189)["building"];out tags center;` [tested].
- Results on 5 Dec 2026:
  - overpass-api.de: first attempt for a different query returned no connection (HTTP 000 after 40 s). A retry returned HTTP 200 with a building tagged `addr:housenumber 7302, addr:street Dickinson Avenue, height 5.93...` [tested].
  - overpass.kumi.systems: HTTP 200 with the error "open64: 2 No such file or directory /opt/osm/db//osm3s_osm_base" [tested].
  - overpass.private.coffee: same database error [tested].
  - overpass.maprva.org, ovp.dresel.systems, overpass.osm.ch: HTTP 200 with empty `elements` [tested]. maprva and osm.ch are regional, so empty is expected. dresel returned empty for a point that the main server answered, so I do not trust it without its region path.
- So your empty-body result is reproducible on some mirrors. Use the Overture route instead of live Overpass for production.
- The status endpoint returned HTTP 406 to a plain curl [tested].

## Overture Maps buildings

- Schema: https://docs.overturemaps.org/schema/reference/buildings/building/ [page]. Fields: `height` (m), `num_floors`, `num_floors_underground`, `min_height`, `roof_shape`, `roof_direction`, `roof_orientation`, `roof_height`, `roof_material`, `roof_color`, `facade_material`, `facade_color`. The enumeration values are on the linked `roof_shape` type page, which I did not read.
- License and attribution: https://docs.overturemaps.org/attribution/ [page]. The buildings theme is ODbL. Sources include OpenStreetMap (ODbL), Esri Community Maps (CC BY 4.0), Microsoft ML Buildings, Google Open Buildings (CC BY 4.0) and the USGS 3D Elevation Program (no license name listed). The page says Microsoft data is ODbL, while Microsoft's own repo says CDLA Permissive 2.0. The two conflict.
- Releases: https://stac.overturemaps.org/catalog.json lists `2026-11-18.0` as latest [tested].
- How to query one building without downloading a continent: read the GeoParquet on S3 with DuckDB and filter on the `bbox` struct column so only the matching row groups are fetched. No account or key. Query run [tested]:

```
SET geometry_always_xy=true; SET s3_region='us-west-2';
select id, height, num_floors, roof_shape, facade_material, sources, names.primary,
       ST_Area_Spheroid(geometry) area_m2, ST_AsText(geometry)
from read_parquet('s3://overturemaps-us-west-2/release/2026-11-18.0/theme=buildings/type=building/*', hive_partitioning=1)
where bbox.xmin<=-76.93798 and bbox.xmax>=-76.93838 and bbox.ymin<=38.98113 and bbox.ymax>=38.98073
```

- Result, 7400 Baltimore Ave, 3 buildings in the box. Trimmed: one "Bank of America" building, height 4.009 m, `has_parts` true, sources OSM way 34068754 plus Microsoft ML Buildings for `/properties/height` (confidence 0.988), area 580 m2. Another building height 10.82 m, subtype commercial, class retail, `roof_shape` flat, 143 m2. "Raising Cane's" height 3.45 m, 319 m2 [tested].
- Result, 4602 Hartwick Rd, neighbouring buildings: heights 5.41 m, 5.93 m, 7.52 m and 9.31 m, each `roof_shape` gabled, source OSM from 2018, areas 66 to 153 m2 [tested].
- Timing: 3.8 s warm-up error run, then 25.8 s for both queries, cold, on a home connection [tested]. For a live app, pre-extract Prince George's County to a small GeoParquet or SQLite file, or use Overture's PMTiles.
- Catch: height and roof shape are sparse and come from other sources (OSM volunteers, Microsoft ML estimates), so the field is often null. Facade material was null in every row I saw. ODbL requires attribution and share-alike if you publish a derived database.

## Microsoft Global ML Building Footprints

- Repo: https://github.com/microsoft/GlobalMLBuildingFootprints [page].
- License: the repo says CDLA Permissive 2.0, not ODbL [page].
- Format: line-delimited GeoJSON in `.csv.gz` files split by country and quadkey, indexed by `dataset-links.csv`. Also on Planetary Computer. A separate US repo (USBuildingFootprints) exists [page].
- Height: only some buildings have an estimated height in meters from a neural network. Missing values are null in new releases. Confidence scores cover footprints, not heights. Latest update 2026-11-12. Buildings under 10 m2 were removed [page].
- Not tested, because the files are per-quadkey bulk downloads. Overture already carries this data and is easier to query.
- Catch: no roof shape, no stories, quality varies in dense areas.

## USGS 3DEP lidar and The National Map

- Elevation point service: `https://epqs.nationalmap.gov/v1/json?x=-76.935189&y=38.979196&wkid=4326&units=Meters&includeDate=true` returned `value 19.879486084, resolution 1, AcquisitionDate 11/3/2023` [tested]. That is ground elevation, not roof height.
- Product search: `https://tnmaccess.nationalmap.gov/api/v1/products?bbox=-76.9352,38.9791,-76.9351,38.9792&datasets=Lidar%20Point%20Cloud%20(LPC)&max=5` returned 2 products. The newer is "MD_Central_Processing_D24 209NE04", published 2026-03-05, a 218,863,603 byte LAZ file. The other is a 2015 Sandy QL2 tile of 125 MB [tested]. The 1 m DEM products are 409 MB and 540 MB [tested]. I downloaded none of them.
- Public lidar on AWS: `https://usgs-lidar-public.s3.amazonaws.com/` lists Maryland projects such as `MD_Southeast_1_2019` and `MD_Western_1_D21` [tested]. The D24 project above was not in my truncated listing.
- Can a small app get a real roof height for one address quickly? Not with a plain request. You would stream only the points inside a footprint from an Entwine Point Tile index with PDAL, then take the 90th percentile of first returns minus ground. That is a server-side job of seconds to tens of seconds per building, and I did not test it. Roof shape would need plane fitting on top.
- License: US government work, public domain. I did not read the USGS policy page, so mark as **not confirmed on the source page**.

## Maryland statewide real property open data (SDAT)

- Dataset id: `ed4q-f8tm`, named "Maryland Real Property Assessments_Hidden Property Owner Names", license Public Domain, attribution "SDAT (State Department of Assessments and Taxation) and MDP (Maryland Department of Planning)" [tested via https://opendata.maryland.gov/api/views/ed4q-f8tm.json]. Other ids in the catalog: `w8th-47fz` (fields reference), `w3eb-4mzd` (Prince George's County only, owner names hidden) [tested via the catalog API].
- Address fields: `premise_address_number_mdp_field_premsnum_sdat_field_20` (zero padded, "04602"), `premise_address_name_mdp_field_premsnam_sdat_field_23` ("HARTWICK"), `premise_address_type_mdp_field_premstyp_sdat_field_24`, `premise_address_zip_code_mdp_field_premzip_sdat_field_26`, `mdp_street_address_mdp_field_address` ("4602 HARTWICK RD"), plus `mdp_latitude_mdp_field_digycord_converted_to_wgs84` and the matching longitude field [tested].
- Building fields [tested]:
  - Year built: `c_a_m_a_system_data_year_built_yyyy_mdp_field_yearblt_sdat_field_235`
  - Stories: `c_a_m_a_system_data_number_of_stories_mdp_field_bldg_story_sdat_field_240` (returned "0" for all four tested homes, so unreliable)
  - Structure area: `c_a_m_a_system_data_structure_area_sq_ft_mdp_field_sqftstrc_sdat_field_241`
  - Land area: `c_a_m_a_system_data_land_area_mdp_field_landarea_sdat_field_242`
  - Construction (exterior material class): `additional_c_a_m_a_data_dwelling_construction_code_mdp_field_strucnst_sdat_field_263` (values like "Brick (007)", "Frame (002)")
  - Style text with stories and basement: `additional_c_a_m_a_data_building_style_code_and_description_mdp_field_strustyl_descstyl_sdat_field_264`
  - Grade: `c_a_m_a_system_data_dwelling_grade_code_and_description_mdp_field_strugrad_strudesc_sdat_field_230`
- Working query (returns the 4602 Hartwick record) [tested]:
  `https://opendata.maryland.gov/resource/ed4q-f8tm.json?$where=premise_address_name_mdp_field_premsnam_sdat_field_23 like 'HARTWICK%' AND premise_address_zip_code_mdp_field_premzip_sdat_field_26 like '20740%' AND premise_address_number_mdp_field_premsnum_sdat_field_20='04602'` (URL encode the spaces and quotes; zero padding is required, '4602' returned nothing).
- Response, trimmed, for 4602 Hartwick Rd: year built 1943, structure area 994 sq ft, land area 6,250, construction "Brick (007)", style "STRY 2 Story No Basement (0005)", grade "Average (4)", lat 38.979196, lon -76.935189, land use "Residential (R)" [tested]. For 4506 Hartwick Rd: 1922, 1,162 sq ft, "Frame (002)", "STRY 1 1/2 Story With Basement (0004)" [tested].
- 7400 Baltimore Ave returned no row under the pattern I tried (the number may be stored differently on a commercial or condo account) [tested].
- Rate limit: Socrata allows unauthenticated use but throttles by IP. I did not read the policy page, so mark the limit as **not determined**.
- Catch: the structure area field is the footprint-level building area, not necessarily finished living area. Stories must be parsed from the style text. Vacant parcels return year 0000.

## Year built and floors outside Maryland

Checked 5 Dec 2026 for any free, keyless source that gives the real year built, or a real story count, for an address outside Maryland.

**National Structure Inventory (NSI).** `GET https://nsi.sec.usace.army.mil/nsiapi/structures?bbox=<closed lon,lat ring>` returns GeoJSON points with no key [tested]. At 7403 Dartmouth Ave, College Park the point gave `num_story: 2`, `source: "P"`, `occtype: "RES1-2SWB"` and `usastrucid: "7305607"`, which is the `BUILD_ID` of the same house in USA Structures [tested]. A malformed `bbox` still returns a feature from somewhere else in the country, so a caller has to check that the point falls inside its footprint [tested].

- `med_yr_blt` is "the median year built of structures within the Census tract" in the current technical documentation [page]. Older catalogs call it a block median [search]. Either way it is an area median, not the house. At 4602 Hartwick Rd it is 2002 and SDAT says 1943 [tested]. Chalkline does not show it.
- A per-building year built field exists but is a Private Field, "restricted to federal users and mission partners" [page].
- `source` is the source of the first version of the record: P for parcel, H for HIFLD [page].
- `num_story` comes from parcel data where the parcel has it. Otherwise NSI estimates it: over 5 m tall means at least two stories, plus one per further 3.1 m, and with no height or footprint it is drawn at random from a distribution by year built and Census region. For multi-family (RES3) and non-residential buildings the documentation says parcel values are "generally less reliable" and the count is mostly estimated [page]. The record does not say which method set its value.
- Chalkline uses `num_story` only from parcel records (`source` P) of single-family and manufactured homes (`occtype` RES1 and RES2), the case the documentation says comes from parcels. Campus buildings in College Park came back as HIFLD records all set to 6 stories, and a Montana farmhouse as an HIFLD agricultural record [tested]. Both now fall back to Chalkline's own estimate.
- Documentation: https://www.hec.usace.army.mil/confluence/nsi/technicalreferences/latest/technical-documentation [page].

**Other nationwide sources.** None gives a free per-building year built.

| Source | Year built | Notes |
|---|---|---|
| FEMA and ORNL USA Structures | No | Field list has height, occupancy and area, no year [tested] |
| Microsoft building footprints | No | Geometry and an imagery date only [page] |
| Overture buildings | No | Height, floors, roof and facade, no construction date [page] |
| OpenStreetMap `start_date` | Rarely | About 2.4% of buildings worldwide, most from Dutch and LA County imports [page]. US coverage elsewhere not measured |
| Census ACS `B25035_001E` | Block group median only | Not per building, and the API now asks for a free key [tested] |
| Regrid `yearbuilt` | Yes, paid | Free use is a trial or 2,000 records a month, web app terms unconfirmed [page] |
| ATTOM, LightBox | Yes, paid | Not priced |
| Federal parcel layer | None exists | No nationally consistent parcel data [page] |

**Statewide open parcels.** Some states publish assessor data with a year built through a keyless ArcGIS service. These answered a live query with real values on 5 Dec 2026 [tested]. Only Connecticut states an open license. The others carry a disclaimer and no stated license, so ask before using them.

| State | Year built field | Service | License |
|---|---|---|---|
| Massachusetts | `YEAR_BUILT`, also `STORIES` | services1.arcgis.com/hGdibHYSPO59RG1h/arcgis/rest/services/Massachusetts_Property_Tax_Parcels/FeatureServer/0 | Disclaimer only |
| North Carolina | `structyear`, filled for 2.7M of 5.9M parcels | services.nconemap.gov/secure/rest/services/NC1Map_Parcels/MapServer/1 | Terms page did not load |
| Florida | `ACT_YR_BLT`, `EFF_YR_BLT` | services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer/0 | Counties own the data, disclaimer only |
| New Jersey | `YR_CONSTR` (MOD-IV) | services2.arcgis.com/XVOqAjTOJ5P6ngMu/arcgis/rest/services/Parcels_Composite_NJ_WM/FeatureServer/0 | Asks for NJOGIS credit |
| Connecticut | `AYB` actual, `EYB` effective | services3.arcgis.com/3FL1kr7L4LvwA2Kb/arcgis/rest/services/Connecticut_CAMA_and_Parcel_Layer/FeatureServer/0 | CC0 |
| Minnesota | `year_built`, 60 of 87 counties | enterprise.gisdata.mn.gov/aghost/rest/services/us_mn_state_mngeo/plan_parcels_open/FeatureServer/0 | Disclaimer only |
| Utah | `BUILT_YR`, also `FLOORS_CNT`, one service per county | e.g. services1.arcgis.com/99lidPhWCzftIe9K/arcgis/rest/services/Parcels_SaltLake_LIR/FeatureServer/0 | Disclaimer only |
| Texas | `year_built`, not every county | StratMap land parcels, download only, the query endpoint refused | No formal license |

Montana, Wisconsin, Washington, Vermont, Ohio, Indiana, Tennessee and Arkansas publish statewide parcels without a year built field [tested]. Montana's separate per-county CAMA downloads may have one, unconfirmed.

**Decision.** Nothing free covers the whole country, so `year_built` stays null outside Maryland rather than showing the NSI tract median. The state services above are candidates for a later, per-state source. Connecticut is the first to add, since it is CC0.

## Prince George's County open data

- Address points layer: `https://gis.princegeorgescountymd.gov/arcgis/rest/services/Property/AddressPoints/MapServer/0` [tested]. Query `COMPLETE_ADDRESS_NUMBER='4602' AND COMPLETE_STREET_NAME like 'HARTWICK%'` returned `COMPLETE_STREET_NAME "HARTWICK ROAD", ZIP_CODE 20740`, geometry x -76.93523575, y 38.97920131 (WGS84 with `outSR=4326`) [tested]. This point sits on the house, 13 m from the Census point.
- Parcels with SDAT data: `Property/Property_Flattened/MapServer/0`. Fields read include `ACCOUNT`, `HOUSE_NUMBER`, `STREET_NAME`, `DWELLING_TYPE`, `DWELLING_STORY_CODE`, `STRUCTURE_SQ_FT`, `YEAR_BUILT`, `LAND_AREA_SQFT`, `OWNER_NAME`, `ZONE_CODE1` [tested, fields only, no record queried]. It has a story code that the state dataset lacks. It also carries owner names, so do not store them.
- Services present under `Property`: AddressPoints, Property_Centroids, Property_Flattened, Property [tested]. The county services root lists many folders (Planning, Floodplain, Zoning) [tested].
- Building footprint layer: a search summary says a county layer holds buildings captured at 1:1200, but I could not find its service path [search]. The `Data311/PGMD_Data311` service exposed only an address layer [tested].
- Terms: layer text from a search summary says some layers need approval or an acknowledgement in metadata [search]. Not confirmed on the source pages.
- Catch: the county portal data.princegeorgescountymd.gov is on Socrata, but a catalog search returned other cities, so I did not find a county building footprint dataset there.

## Google Photorealistic 3D Tiles

- Overview: https://developers.google.com/maps/documentation/tile/3d-tiles [page]. Root URL `https://tile.googleapis.com/v1/3dtiles/root.json?key=...`, one root request supports at least 3 hours of tile requests, needs a billing account. The page says "many of the world's populated areas" and does not list College Park. Coverage near College Park is **not determined**.
- Policies: https://developers.google.com/maps/documentation/tile/policies [page].
  - Attribution from each tile's glTF `copyright` field must be shown in a line with the Google Maps logo (16 to 19 dp).
  - "You may overlay your own 3D objects, but only if they weren't extracted, traced, or derived from the tiles."
  - Do not pre-fetch, index, store or bulk download tiles. Honor Cache-Control.
  - Do not "build 3D or terrain models" from the content, and do not export or extract it.
  - Permitted use is map visualization only. Image analysis, object detection and geodata extraction are prohibited.
- Price: https://developers.google.com/maps/billing-and-pricing/pricing [page]. Photorealistic 3D Tiles (Enterprise category), 1,000 free root requests per month, then $6.00 per 1,000 up to 100,000.
- General terms: https://cloud.google.com/maps-platform/terms section 3.2.3 [page]. No scraping or rehosting, no caching beyond the service terms, no content created from Google content (it names "create 3D building models from 45 degree Imagery" and training ML models), and no re-creating Google products.
- Not tested, needs a key.
- Catch: you can pin scope to the tiles at runtime, but you cannot save any geometry or screenshot taken from them as your own model. A saved scope should store coordinates and a footprint reference, not Google geometry. Whether a screenshot in a customer PDF is allowed is **not determined**.

## Google Maps JavaScript API, 3D Maps

- Overview: https://developers.google.com/maps/documentation/javascript/3d/overview [page]. `Map3DElement` (`<gmp-map-3d>`) supports `Marker3DElement`, `Polyline3DElement`, `Polygon3DElement`, `PopoverElement` and `Model3DElement` (custom glTF at real coordinates), plus camera control with tilt, heading and range and `flyCameraTo`. Photorealistic imagery shows in SATELLITE and HYBRID modes. The quick start loads with `v=beta`, so GA status is **not determined**.
- Billing SKU: not named on that page. The pricing page has no "Map3DElement" row. The closest candidate is "Immersive Maps" at 5,000 free then $7.00 per 1,000, which I could not confirm [page, inferred].
- Annotation rule: the 3D Tiles policy allows overlaying your own objects if not derived from the tiles [page]. This is the route to pin scope items.
- Not tested, needs a key.

## Google Street View Static API

- Policies: https://developers.google.com/maps/documentation/streetview/policies [page]. Show Google Maps attribution. Do not pre-fetch, index, store or bulk download images (panorama IDs can be stored). Do not alter the logo. Do not "create content based on Google Maps Content", which names building 3D or terrain models.
- Price: Essentials, 10,000 free per month, then $7.00 per 1,000 [page, pricing URL above].
- Not tested, needs a key. Street View needs a key even for the metadata call, so I did not try it.
- Catch: a facade photo is a useful reference for the customer but cannot be stored on the job, and it is street-side imagery from some past date.

## Google Aerial View API

- Overview: https://developers.google.com/maps/documentation/aerial-view/overview [page]. Pre-rendered 3D flyover videos of US postal addresses where Google can render them. Calls: `lookupVideoMetadata`, `lookupVideo`, `renderVideo`. "You cannot download, store, or cache the aerial view videos." The `video_ID` can be cached per the service terms [page, https://cloud.google.com/maps-platform/terms/maps-service-terms].
- Price: Pro category, 5,000 free per month, then $16.00 per 1,000 [page].
- Not tested, needs a key.
- Catch: a video cannot carry pins, so it only suits a preview.

## Google Solar API

- Fields: https://developers.google.com/maps/documentation/solar/building-insights [page]. `buildingInsights:findClosest` returns the building center and bounding box, roof area (`wholeRoofStats.areaMeters2`), and `roofSegmentStats[]` with `pitchDegrees`, `azimuthDegrees` and `planeHeightAtCenterMeters`.
- Coverage levels: HIGH 0.1 m, MEDIUM 0.25 m, BASE 0.25 m, by an interactive map I could not read [page: https://developers.google.com/maps/documentation/solar/coverage]. Coverage of College Park is **not determined**.
- Permitted use: the service terms limit Solar API to feasibility, design or installation of energy systems and the downstream proposal, and allow caching Solar Data for up to 30 days [page: https://cloud.google.com/maps-platform/terms/maps-service-terms, section 21]. A scope-of-work tool for roofing or siding is not that use, so assume it is **not allowed** without Google's written approval.
- Price: Building Insights Essentials, 10,000 free then $10.00 per 1,000. Data Layers, 1,000 free then $75.00 per 1,000 [page].
- Not tested, needs a key.

## Cesium ion and Cesium OSM Buildings

- Pricing: https://cesium.com/platform/cesium-ion/pricing/ [page]. Community free for personal and non-commercial use (10 GB storage, 15 GB per month streaming). Commercial $149 per month individual or $524 team. Premium $499 or $874. Google Photorealistic 3D Tiles is offered on every tier, metered in root tiles per month: 1,000 (Community), 5,000 (Commercial), 10,000 (Premium).
- OSM Buildings: https://cesium.com/platform/cesium-ion/content/cesium-osm-buildings/ [page]. Global, updated quarterly, built from OSM. `cesium#estimatedHeight` is the recorded height, or building levels at 3 m per level with a minimum of one level. Attribution "© OpenStreetMap contributors" is required. Needs a free ion account, which I did not create.
- Catch: when ion streams Google tiles, Google's rules still apply. The free tier covers evaluation, not a paid product.

## Mapbox

- Terms: https://www.mapbox.com/legal/tos [page]. License is non-exclusive and revocable. Non-production use is allowed, but categories including real estate and business intelligence "require a separate commercial license" for production use (as the page words it).
- Building data: https://docs.mapbox.com/data/tilesets/reference/mapbox-streets-v8/ [page]. The `building` layer has `height`, `min_height`, `extrude`, `underground` and `type`. Heights come from OSM and assume about 3 m per level. There is no roof shape field.
- Not tested, needs a token. It adds nothing that Overture lacks and carries a licensing risk for a home-improvement app.

## NAIP and Esri aerial imagery

- USGS NAIP service: `https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer` described as "a mosaic primarily of 0.6 meter resolution 4-band imagery", credit "USGS, USDA, The National Map: Orthoimagery. January 09, 2025" [tested].
- Request: `.../ImageServer/exportImage?bbox=-76.9362,38.9785,-76.9342,38.9798&bboxSR=4326&size=512,512&imageSR=4326&format=jpg&f=image` returned HTTP 200, a 57,112 byte 512 by 512 JPEG [tested].
- A USGS media page lists NAIP as public domain [search]. I did not read the USGS policy page myself.
- Maryland's own 2023 NAIP ImageServer exists at https://mdgeodata.md.gov/imagery/rest/services/NAIP/MD_NAIPImagery/ImageServer [search], and a six-inch Maryland imagery service at https://geodata.md.gov/imap/rest/services/Imagery/MD_SixInchImagery/ImageServer [search]. Neither was requested. The Maryland metadata lists no use limitations [search].
- Esri World Imagery: Esri says commercial use of Living Atlas content needs contact with Esri, and lists harvesting basemap tiles as restricted [search]. Pricing and a free threshold were not found. Treat Esri imagery as **not cleared** for Chalkline.
- Catch: NAIP is nadir-only at about 0.6 m and seasonal, so it will not show facades.

## Zillow, Redfin and Realtor.com

- Zillow: the terms page returned HTTP 403 to my fetch. Its robots.txt opens with "Access to and use of Zillow.com is governed by our Terms of Use" and allows only `/homes/for_sale/$` for all agents [tested]. A search summary says the terms ban bots and scrapers, and that Zillow pursued a data company over photos [search]. Treat Zillow data and photos as off limits, matching what you assumed.
- Redfin: https://www.redfin.com/about/terms-of-use [page]. Section 2.3.5: "You may not automatedly crawl or query the Services for any purpose or by any means." Section 2.9.4 bars collecting, storing or summarizing information, including scraping and data mining. Section 2.9.1 says information obtained is for personal, non-commercial use. Violation revokes access (2.3.3). I read the first 100,000 of 371,000 characters.
- Realtor.com: the page fetch was blocked. Its robots.txt begins "Per https://www.realtor.com's Terms of Service, scraping data from this website is unauthorized without the express written permission" [tested].
- Legal use: all three forbid it. Photos are also owned by the MLS and photographers.

## What I could not determine

- Whether Google Photorealistic 3D Tiles and Map3DElement cover College Park, Maryland. The docs list no regions and I had no key. Test with a key in the browser.
- Whether Google Solar covers College Park (the coverage map is interactive).
- The billing SKU for Map3DElement loads, and whether it is GA.
- Whether a screenshot or PDF export of a Google 3D view with pins is allowed. The policies cover caching and derivation but do not mention exports.
- A county or state building footprint layer with a verified service path. Maryland's `geodata.md.gov` structures service returned a maintenance page.
- Overture `roof_shape` enumeration values, and how complete roof shape and height are across Prince George's County. I only sampled two lots.
- Whether `usgs-lidar-public` holds the 2023 to 2026 D24 Maryland lidar as EPT, and the real time to extract a roof height from it.
- Rate limits for Census, SDAT Socrata and the county ArcGIS servers. I read no policy page for them.
- Realtor.com terms, Zillow terms (both blocked for my fetch) and Esri and Maryland NAIP license text, which I only have as search summaries.
- OSM Buildings (osmbuildings.org) terms. The page returned no readable text.
- 7400 Baltimore Ave in the SDAT dataset. My pattern returned nothing.
