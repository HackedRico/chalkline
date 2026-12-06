import pytest

from app.buildings import sources
from app.buildings.sources import CENSUS
from app.buildings.survey import MissingBuilding, describe

MATCH = sources.AddressMatch(address="1 TEST ST", lon=-76.93, lat=38.98)
TEN_METER_SQUARE = [
    (-76.93, 38.98),
    (-76.92988, 38.98),
    (-76.92988, 38.98009),
    (-76.93, 38.98009),
]


NOT_IN_OSM = MissingBuilding("no building here")
USA_STRUCTURES_CREDIT = "FEMA and ORNL USA Structures"
HOUSE_HEIGHT_RULE = "levels from height for a house, 1 under 3.7 m and 2 under 8 m"
HALL_RULE = "levels as 1 for a church, hall, plant or warehouse"


def structure(
    height_m: float | None = None,
    occupancy_class: str | None = "Residential",
    occupancy: str | None = "Single Family Dwelling",
) -> sources.Structure:
    return sources.Structure(
        ring=TEN_METER_SQUARE,
        address=None,
        occupancy_class=occupancy_class,
        occupancy=occupancy,
        height_m=height_m,
    )


def osm_building(**tags: str) -> sources.OsmBuilding:
    return sources.OsmBuilding(
        url="https://osm.test/way/9",
        ring=TEN_METER_SQUARE,
        tags={key.replace("_", ":"): value for key, value in tags.items()},
    )


def credited(sources_list: list[dict[str, str | None]], name: str) -> list[str | None]:
    return [entry["used_for"] for entry in sources_list if entry["name"] == name]


def estimates(sources_list: list[dict[str, str | None]]) -> list[str | None]:
    return [
        entry["used_for"]
        for entry in sources_list
        if entry["name"] == "Chalkline estimate"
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
        if entry["name"] == "Chalkline estimate"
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


@pytest.mark.parametrize(
    ("height_m", "levels"),
    [(2.91, 1), (3.62, 1), (3.76, 2), (7.74, 2), (8.12, 3), (10.01, 3)],
)
def test_house_levels_come_from_the_usa_structures_height(
    height_m: float, levels: int
) -> None:
    building = describe(
        MATCH, NOT_IN_OSM, None, geocoder=CENSUS, structure=structure(height_m)
    )

    assert (building.levels, building.height_m) == (levels, height_m)
    assert building.roof_shape == "gable"
    assert credited(building.sources, USA_STRUCTURES_CREDIT) == [
        "footprint, building type and height"
    ]
    assert estimates(building.sources) == [
        HOUSE_HEIGHT_RULE,
        "roof shape gable for a house and flat otherwise",
    ]


def test_store_levels_come_from_the_usa_structures_height() -> None:
    store = structure(6.7, "Commercial", "Retail Trade")

    building = describe(MATCH, NOT_IN_OSM, None, geocoder=CENSUS, structure=store)

    assert (building.levels, building.height_m, building.roof_shape) == (2, 6.7, "flat")
    assert estimates(building.sources)[0] == "levels from height at 3.2 m per level"


@pytest.mark.parametrize(
    ("osm", "found"),
    [
        (NOT_IN_OSM, structure(14.73, "Industrial", "Light")),
        (NOT_IN_OSM, structure(22.12, "Commercial", "Wholesale Trade")),
        (osm_building(building="yes"), structure(9.63, "Assembly", "Religious")),
        (osm_building(building="church", height="53"), None),
        (osm_building(building="warehouse", height="11 m"), None),
    ],
)
def test_hall_or_warehouse_has_one_level_whatever_its_height(
    osm: sources.OsmBuilding | MissingBuilding, found: sources.Structure | None
) -> None:
    building = describe(MATCH, osm, None, geocoder=CENSUS, structure=found)

    assert building.levels == 1
    assert building.height_m > 9
    assert estimates(building.sources)[0] == HALL_RULE


def test_manufactured_home_has_one_level() -> None:
    home = structure(None, "Residential", "Manufactured Home")

    building = describe(MATCH, NOT_IN_OSM, None, geocoder=CENSUS, structure=home)

    assert (building.levels, building.height_m, building.roof_shape) == (
        1,
        3.2,
        "gable",
    )
    assert estimates(building.sources)[0] == "levels as 1 for a manufactured home"


def test_small_apartment_building_is_drawn_like_a_house() -> None:
    two_flat = structure(None, "Residential", "Multi - Family Dwelling")

    building = describe(MATCH, NOT_IN_OSM, None, geocoder=CENSUS, structure=two_flat)

    assert (building.levels, building.roof_shape) == (2, "gable")


def test_unclassified_structure_leaves_the_building_type_to_the_size_rule() -> None:
    unknown = structure(None, "Unclassified", "Unclassified")

    building = describe(MATCH, NOT_IN_OSM, None, geocoder=CENSUS, structure=unknown)

    assert building.roof_shape == "gable"
    assert credited(building.sources, USA_STRUCTURES_CREDIT) == ["footprint"]


def test_osm_levels_and_height_outrank_the_usa_structures_height() -> None:
    osm = osm_building(building_levels="2", height="9.5")

    building = describe(MATCH, osm, None, geocoder=CENSUS, structure=structure(3.1))

    assert (building.levels, building.height_m) == (2, 9.5)
    assert credited(building.sources, USA_STRUCTURES_CREDIT) == ["building type"]


def test_maryland_levels_outrank_the_usa_structures_height() -> None:
    split_level = sources.Assessment(
        year_built=1962, living_area_sqft=1500, levels=1, is_dwelling=True
    )

    building = describe(
        MATCH, NOT_IN_OSM, split_level, geocoder=CENSUS, structure=structure(4.9)
    )

    assert (building.levels, building.height_m) == (1, 4.9)
    assert credited(building.sources, USA_STRUCTURES_CREDIT) == ["footprint and height"]


def test_osm_building_type_outranks_the_usa_structures_use() -> None:
    osm = osm_building(building="retail")

    building = describe(MATCH, osm, None, geocoder=CENSUS, structure=structure(None))

    assert (building.levels, building.roof_shape) == (1, "flat")
    assert credited(building.sources, USA_STRUCTURES_CREDIT) == []
