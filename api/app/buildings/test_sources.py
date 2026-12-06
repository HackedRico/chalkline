import dataclasses
from urllib.parse import parse_qs

import httpx
import pytest

from app.buildings import sources
from conftest import FakeNetwork

MARYLAND_HOST = "opendata.maryland.gov"
OVERPASS_HOST = "overpass-api.de"
NAIP_HOST = "imagery.nationalmap.gov"
CENSUS_ROADS_HOST = "tigerweb.geo.census.gov"
NSI_HOST = "nsi.sec.usace.army.mil"
JPEG = b"\xff\xd8\xff\xe0 aerial"
HOUSE = sources.CensusMatch(
    address="4602 HARTWICK RD, COLLEGE PARK, MD, 20740",
    lon=-76.93,
    lat=38.98,
    house_number="4602",
    street_name="HARTWICK",
    zip_code="20740",
    state="MD",
)


def maryland_answers(network: FakeNetwork, records: list[dict[str, str]]) -> None:
    network.override(
        MARYLAND_HOST,
        lambda request: httpx.Response(200, json=records, request=request),
    )


def record(style: str, year: str = "1943", area: str = "994") -> dict[str, str]:
    return {sources.MD_STYLE: style, sources.MD_YEAR_BUILT: year, sources.MD_AREA: area}


@pytest.mark.parametrize(
    ("style", "levels", "is_dwelling"),
    [
        ("STRY 1 1/2 Story With Basement (0004)", 2, True),
        ("STRY 2 Story No Basement (0005)", 2, True),
        ("STRY Split Foyer (0013)", None, True),
        ("STORE Retail (C115)", None, False),
    ],
)
def test_maryland_style_text_gives_levels(
    network: FakeNetwork, style: str, levels: int | None, is_dwelling: bool
) -> None:
    maryland_answers(network, [record(style)])

    with sources.open_client() as client:
        assessment = sources.maryland_assessment(client, HOUSE)

    assert assessment == sources.Assessment(
        year_built=1943, living_area_sqft=994, levels=levels, is_dwelling=is_dwelling
    )


def test_maryland_query_pads_the_house_number(network: FakeNetwork) -> None:
    maryland_answers(network, [record("STRY 1 Story No Basement (0001)")])

    with sources.open_client() as client:
        sources.maryland_assessment(client, HOUSE)

    assert "'04602'" in network.requests[-1].url.params["$where"]


def test_maryland_zero_values_mean_unknown(network: FakeNetwork) -> None:
    maryland_answers(network, [record("", year="0000", area="0")])

    with sources.open_client() as client:
        assessment = sources.maryland_assessment(client, HOUSE)

    assert assessment is not None
    assert (assessment.year_built, assessment.living_area_sqft) == (None, None)


def test_ambiguous_maryland_records_are_skipped(network: FakeNetwork) -> None:
    maryland_answers(network, [record("STRY"), record("STRY")])

    with sources.open_client() as client:
        assert sources.maryland_assessment(client, HOUSE) is None


def test_maryland_is_not_asked_about_other_states(network: FakeNetwork) -> None:
    virginia = dataclasses.replace(HOUSE, state="VA")

    with sources.open_client() as client:
        assert sources.maryland_assessment(client, virginia) is None

    assert network.requests == []


def test_overpass_runtime_remark_counts_as_a_failure(network: FakeNetwork) -> None:
    network.override(
        "overpass-api.de",
        lambda request: httpx.Response(
            200,
            json={"elements": [], "remark": "runtime error: out of memory"},
            request=request,
        ),
    )
    network.override(
        "overpass.kumi.systems",
        lambda request: httpx.Response(200, text="", request=request),
    )

    with sources.open_client() as client:
        reply = sources.overpass_nearby(client, -76.93, 38.98, 60, 250)

    assert isinstance(reply, sources.NoAnswer)
    assert network.hosts() == ["overpass-api.de", "overpass.kumi.systems"]


def test_requests_identify_chalkline(network: FakeNetwork) -> None:
    maryland_answers(network, [])

    with sources.open_client() as client:
        sources.maryland_assessment(client, HOUSE)

    assert network.requests[-1].headers["user-agent"] == sources.USER_AGENT


def test_overpass_nearby_sorts_one_reply_into_buildings_and_roads(
    network: FakeNetwork,
) -> None:
    corners = [(-76.93, 38.98), (-76.9299, 38.98), (-76.9299, 38.9801), (-76.93, 38.98)]
    house = {
        "type": "way",
        "id": 5,
        "tags": {"building": "house"},
        "geometry": [{"lon": lon, "lat": lat} for lon, lat in corners],
    }
    street = {
        "type": "way",
        "id": 7,
        "tags": {"highway": "residential"},
        "geometry": [{"lat": 38.98, "lon": -76.93}, {"lat": 38.981, "lon": -76.93}],
    }
    single_node = {
        "type": "way",
        "id": 8,
        "tags": {"highway": "footway"},
        "geometry": [{"lat": 38.98, "lon": -76.93}],
    }
    network.override(
        OVERPASS_HOST,
        lambda request: httpx.Response(
            200, json={"elements": [street, single_node, house]}, request=request
        ),
    )

    with sources.open_client() as client:
        nearby = sources.overpass_nearby(client, -76.93, 38.98, 60, 250)

    assert nearby == sources.OsmNearby(
        buildings=[
            sources.OsmBuilding(
                url="https://www.openstreetmap.org/way/5",
                ring=corners,
                tags={"building": "house"},
            )
        ],
        roads=[
            sources.OsmRoad(
                url="https://www.openstreetmap.org/way/7",
                line=[(-76.93, 38.98), (-76.93, 38.981)],
                tags={"highway": "residential"},
            )
        ],
    )
    query = parse_qs(network.requests[-1].content.decode())["data"][0]
    assert 'way(around:60,38.98,-76.93)["building"]' in query
    assert 'way(around:250,38.98,-76.93)["highway"]' in query
    assert network.hosts() == [OVERPASS_HOST]


def test_naip_aerial_asks_for_the_square_and_returns_the_jpeg(
    network: FakeNetwork,
) -> None:
    network.override(
        NAIP_HOST,
        lambda request: httpx.Response(
            200, content=JPEG, headers={"content-type": "image/jpeg"}, request=request
        ),
    )

    with sources.open_client() as client:
        jpeg = sources.naip_aerial(
            client, (-76.9315, 38.9788), (-76.9292, 38.9806), 1536
        )

    assert jpeg == JPEG
    params = network.requests[-1].url.params
    assert params["bbox"] == "-76.9315000,38.9788000,-76.9292000,38.9806000"
    assert (params["bboxSR"], params["imageSR"]) == ("4326", "4326")
    assert (params["size"], params["format"]) == ("1536,1536", "jpg")


@pytest.mark.parametrize(
    ("status", "content_type"),
    [(504, "text/html"), (200, "application/json")],
)
def test_naip_answer_that_is_not_a_photo_is_skipped(
    network: FakeNetwork, status: int, content_type: str
) -> None:
    network.override(
        NAIP_HOST,
        lambda request: httpx.Response(
            status,
            content=b'{"error": {"code": 400}}',
            headers={"content-type": content_type},
            request=request,
        ),
    )

    with sources.open_client() as client:
        jpeg = sources.naip_aerial(
            client, (-76.9315, 38.9788), (-76.9292, 38.9806), 1536
        )

    assert isinstance(jpeg, sources.NoAnswer)


def test_usa_structures_gives_outline_address_use_and_height(
    network: FakeNetwork,
) -> None:
    with sources.open_client() as client:
        structures = sources.usa_structures(
            client, -76.930669226443, 38.979307301809, 2000, "7403"
        )

    assert not isinstance(structures, sources.NoAnswer)
    house = next(
        found for found in structures if found.address == "7403 DARTMOUTH AVENUE"
    )
    assert (house.occupancy_class, house.occupancy) == (
        "Residential",
        "Single Family Dwelling",
    )
    assert house.height_m == 7.47
    assert len(house.ring) == 5
    assert network.requests[-1].url.params["where"] == "PROP_ADDR LIKE '7403 %'"


def test_usa_structures_error_body_counts_as_no_answer(network: FakeNetwork) -> None:
    network.override(
        "services2.arcgis.com",
        lambda request: httpx.Response(
            200, json={"error": {"code": 504, "message": "timeout"}}, request=request
        ),
    )

    with sources.open_client() as client:
        reply = sources.usa_structures(client, -76.93, 38.98, 60)

    assert isinstance(reply, sources.NoAnswer)


def test_usa_structures_is_not_asked_about_an_unusual_house_number(
    network: FakeNetwork,
) -> None:
    with sources.open_client() as client:
        assert sources.usa_structures(client, -76.93, 38.98, 2000, "12' OR 1=1") == []

    assert network.requests == []


def inventory_point(
    lon: float,
    lat: float,
    stories: int | None,
    source: str = "P",
    occupancy: str = "RES1-2SNB",
) -> dict:
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": {
            "num_story": stories,
            "source": source,
            "occtype": occupancy,
            "med_yr_blt": 2002,
        },
    }


def test_nsi_keeps_parcel_story_counts_of_houses_in_the_box_around_the_footprint(
    network: FakeNetwork,
) -> None:
    reply = {
        "type": "FeatureCollection",
        "features": [
            inventory_point(-76.9303, 38.9797, 2),
            inventory_point(-76.9302, 38.9796, None),
            inventory_point(-76.9301, 38.9795, 0),
            inventory_point(-76.9300, 38.9797, 6, source="H"),
            inventory_point(-76.9300, 38.9796, 5, occupancy="RES3A"),
            inventory_point(-76.9301, 38.9796, 1, occupancy="RES2"),
        ],
    }
    network.override(
        NSI_HOST, lambda request: httpx.Response(200, json=reply, request=request)
    )
    ring = [(-76.9304, 38.9796), (-76.9302, 38.9798), (-76.9300, 38.9797)]

    with sources.open_client() as client:
        points = sources.nsi_structures(client, ring)

    assert points == [
        sources.InventoryPoint((-76.9303, 38.9797), stories=2),
        sources.InventoryPoint((-76.9301, 38.9796), stories=1),
    ]
    assert network.requests[-1].url.params["bbox"] == (
        "-76.9304000,38.9796000,-76.9300000,38.9796000,-76.9300000,38.9798000,"
        "-76.9304000,38.9798000,-76.9304000,38.9796000"
    )


def test_nsi_reply_of_another_shape_counts_as_no_answer(network: FakeNetwork) -> None:
    network.override(
        NSI_HOST,
        lambda request: httpx.Response(200, json={"message": "down"}, request=request),
    )

    with sources.open_client() as client:
        reply = sources.nsi_structures(client, [(-76.93, 38.98), (-76.92, 38.99)])

    assert isinstance(reply, sources.NoAnswer)


def test_census_roads_reads_the_local_secondary_and_primary_road_layers(
    network: FakeNetwork,
) -> None:
    layers = {
        "8": [
            road_feature("Dartmouth Ave", "S1400", [[-76.93, 38.98], [-76.93, 38.981]]),
            road_feature(None, "S1730", [[-76.931, 38.98], [-76.931, 38.981]]),
        ],
        "6": [
            {
                "type": "Feature",
                "geometry": {
                    "type": "MultiLineString",
                    "coordinates": [
                        [[-76.94, 38.98], [-76.94, 38.981]],
                        [[-76.94, 38.982], [-76.94, 38.983]],
                    ],
                },
                "properties": {"NAME": "US Hwy 1", "MTFCC": "S1200"},
            }
        ],
        "2": [],
    }

    def layer_answers(request: httpx.Request) -> httpx.Response:
        features = layers[request.url.path.split("/")[-2]]
        return httpx.Response(
            200,
            json={"type": "FeatureCollection", "features": features},
            request=request,
        )

    network.override(CENSUS_ROADS_HOST, layer_answers)

    with sources.open_client() as client:
        roads = sources.census_roads(client, -76.93, 38.98, 120)

    local, secondary = (f"{sources.CENSUS_ROADS_URL}/{layer}" for layer in (8, 6))
    assert roads == [
        sources.CensusRoad(
            url=local,
            line=[(-76.93, 38.98), (-76.93, 38.981)],
            name="Dartmouth Ave",
            is_street=True,
        ),
        sources.CensusRoad(
            url=local,
            line=[(-76.931, 38.98), (-76.931, 38.981)],
            name="",
            is_street=False,
        ),
        sources.CensusRoad(
            url=secondary,
            line=[(-76.94, 38.98), (-76.94, 38.981)],
            name="US Hwy 1",
            is_street=True,
        ),
        sources.CensusRoad(
            url=secondary,
            line=[(-76.94, 38.982), (-76.94, 38.983)],
            name="US Hwy 1",
            is_street=True,
        ),
    ]
    assert [request.url.params["distance"] for request in network.requests] == [
        "120",
        "120",
        "120",
    ]


def test_census_roads_error_body_counts_as_no_answer(network: FakeNetwork) -> None:
    network.override(
        CENSUS_ROADS_HOST,
        lambda request: httpx.Response(
            200, json={"error": {"code": 500, "message": "failed"}}, request=request
        ),
    )

    with sources.open_client() as client:
        reply = sources.census_roads(client, -76.93, 38.98, 120)

    assert isinstance(reply, sources.NoAnswer)


def road_feature(
    name: str | None, feature_class: str, line: list[list[float]]
) -> dict[str, object]:
    return {
        "type": "Feature",
        "geometry": {"type": "LineString", "coordinates": line},
        "properties": {"NAME": name, "MTFCC": feature_class},
    }
