import dataclasses

import httpx
import pytest

from app.buildings import sources
from conftest import FakeNetwork

MARYLAND_HOST = "opendata.maryland.gov"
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
        assert sources.overpass_buildings(client, -76.93, 38.98, 60) is None

    assert network.hosts() == ["overpass-api.de", "overpass.kumi.systems"]


def test_requests_identify_dry_fit(network: FakeNetwork) -> None:
    maryland_answers(network, [])

    with sources.open_client() as client:
        sources.maryland_assessment(client, HOUSE)

    assert network.requests[-1].headers["user-agent"] == sources.USER_AGENT
