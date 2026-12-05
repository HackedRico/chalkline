import pytest

from app.buildings import sources
from app.buildings.survey import CENSUS, MissingBuilding, describe

MATCH = sources.AddressMatch(address="1 TEST ST", lon=-76.93, lat=38.98)
TEN_METER_SQUARE = [
    (-76.93, 38.98),
    (-76.92988, 38.98),
    (-76.92988, 38.98009),
    (-76.93, 38.98009),
]


def estimates(sources_list: list[dict[str, str | None]]) -> list[str | None]:
    return [
        entry["used_for"]
        for entry in sources_list
        if entry["name"] == "Dry Fit estimate"
    ]


@pytest.mark.parametrize(
    ("tags", "levels", "height_m", "roof_shape"),
    [
        ({"building:levels": "2.5", "roof:shape": "hipped"}, 3, 9.6, "hip"),
        ({"height": "30 ft", "roof:shape": "gabled"}, 3, 9.14, "gable"),
        ({"height": "12 m", "roof:shape": "skillion"}, 4, 12.0, "flat"),
        ({"building": "retail"}, 1, 3.2, "flat"),
        ({"building": "house"}, 2, 6.4, "gable"),
        ({"building": "yes"}, 2, 6.4, "gable"),
    ],
)
def test_reads_osm_tags_or_falls_back_to_a_rule(
    tags: dict[str, str], levels: int, height_m: float, roof_shape: str
) -> None:
    osm = sources.OsmBuilding(
        url="https://osm.test/way/9", ring=TEN_METER_SQUARE, tags=tags
    )

    building = describe(MATCH, osm, assessment=None, geocoder=CENSUS)

    assert (building.levels, building.height_m, building.roof_shape) == (
        levels,
        height_m,
        roof_shape,
    )


def test_every_guess_names_its_rule() -> None:
    building = describe(
        MATCH, MissingBuilding("no building here"), assessment=None, geocoder=CENSUS
    )

    assert estimates(building.sources) == [
        "footprint as a 12 m by 9 m rectangle because no building here",
        "levels as 2 for a house and 1 otherwise",
        "height from levels at 3.2 m per level",
        "roof shape gable for a house and flat otherwise",
    ]
    assert all(
        entry["url"] is None and entry["license"] is None
        for entry in building.sources
        if entry["name"] == "Dry Fit estimate"
    )


def test_maryland_dwelling_record_outranks_the_osm_building_type() -> None:
    osm = sources.OsmBuilding(
        url="https://osm.test/way/9", ring=TEN_METER_SQUARE, tags={"building": "retail"}
    )
    dwelling = sources.Assessment(
        year_built=1938, living_area_sqft=1426, levels=None, is_dwelling=True
    )

    building = describe(MATCH, osm, dwelling, geocoder=CENSUS)

    assert (building.levels, building.roof_shape) == (2, "gable")
    assert (building.year_built, building.living_area_sqft) == (1938, 1426)
