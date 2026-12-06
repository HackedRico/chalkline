import dataclasses

import pytest

from app.buildings import matching, sources
from app.buildings.geometry import to_lon_lat
from app.buildings.survey import StreetSide
from conftest import ORIGIN, structure

PRINCETON = sources.CensusMatch(
    address="7503 PRINCETON AVE, COLLEGE PARK, MD, 20740",
    lon=-76.93,
    lat=38.98,
    house_number="7503",
    street_name="PRINCETON",
    zip_code="20740",
    state="MD",
)


def road(
    way: int, kind: str, name: str | None, line: list[tuple[float, float]]
) -> sources.OsmRoad:
    tags = {"highway": kind} | ({"name": name} if name else {})
    return sources.OsmRoad(
        url=f"https://www.openstreetmap.org/way/{way}",
        line=[to_lon_lat(point, ORIGIN) for point in line],
        tags=tags,
    )


def census_road(
    name: str, line: list[tuple[float, float]], is_street: bool = True
) -> sources.CensusRoad:
    return sources.CensusRoad(
        url="https://roads.test/8",
        line=[to_lon_lat(point, ORIGIN) for point in line],
        name=name,
        is_street=is_street,
    )


def test_structure_with_the_address_wins_over_same_number_on_other_streets() -> None:
    other_street = structure("7503 COLUMBIA AVENUE", 0, 0, side_m=30)
    garage = structure("7503 PRINCETON AVENUE", 100, 0, side_m=6)
    house = structure("7503 PRINCETON AVENUE", 110, 0, side_m=10)
    shop = structure("7503 PRINCETON AVENUE", 130, 0, 20, occupancy_class="Commercial")

    found = matching.addressed_structure([other_street, garage, house, shop], PRINCETON)

    assert found is house


@pytest.mark.parametrize(
    ("census_street", "structure_address"),
    [
        ("MIRANDA WOODS", "7503 MIRANDA WOODS LANE"),
        ("5TH", "7503 5 AVENUE"),
        ("65", "7503 US HIGHWAY 65"),
    ],
)
def test_street_names_match_across_spellings(
    census_street: str, structure_address: str
) -> None:
    census = dataclasses.replace(PRINCETON, street_name=census_street)
    found = structure(structure_address, 0, 0)

    assert matching.addressed_structure([found], census) is found


def test_barn_at_the_address_does_not_win_over_the_house() -> None:
    barn = dataclasses.replace(
        structure("7503 PRINCETON AVENUE", 0, 0, side_m=34),
        occupancy="Single Family Dwelling",
    )
    house = dataclasses.replace(
        structure("7503 PRINCETON AVENUE", 100, 0, side_m=12),
        occupancy="Single Family Dwelling",
    )

    assert matching.addressed_structure([barn, house], PRINCETON) is house


def test_large_apartment_building_at_the_address_wins_over_its_shed() -> None:
    apartments = dataclasses.replace(
        structure("7503 PRINCETON AVENUE", 0, 0, side_m=34),
        occupancy="Multi - Family Dwelling",
    )
    shed = dataclasses.replace(
        structure("7503 PRINCETON AVENUE", 100, 0, side_m=4),
        occupancy="Multi - Family Dwelling",
    )

    assert matching.addressed_structure([shed, apartments], PRINCETON) is apartments


def test_no_structure_has_the_address() -> None:
    neighbor = structure("7501 PRINCETON AVENUE", 0, 0)
    unaddressed = structure(None, 20, 0)

    assert matching.addressed_structure([neighbor, unaddressed], PRINCETON) is None


def test_overpass_prefers_the_building_tagged_with_the_address() -> None:
    match = PRINCETON
    near = square_building("way/1", {"addr:housenumber": "7501"}, east_m=0)
    tagged = square_building(
        "way/2",
        {"addr:housenumber": "7503", "addr:street": "Princeton Avenue"},
        east_m=40,
    )

    assert matching.nearest_building([near, tagged], match, match) is tagged


def square_building(
    url: str, tags: dict[str, str], east_m: float
) -> sources.OsmBuilding:
    meters_per_degree = 111_195.08
    lon_scale = 0.777 * meters_per_degree
    corners = [(east_m, 0), (east_m + 10, 0), (east_m + 10, 10), (east_m, 10)]
    ring = [(-76.93 + e / lon_scale, 38.98 + n / meters_per_degree) for e, n in corners]
    return sources.OsmBuilding(url=url, ring=ring, tags=tags)


def test_census_road_named_in_the_address_outranks_a_nearer_one() -> None:
    nearer = census_road("Knox Rd", [(-50, 12), (50, 12)])
    named = census_road("Princeton Ave", [(30, -50), (30, 50)])
    alley = census_road("Princeton Ave", [(5, -50), (5, 50)], is_street=False)

    side = matching.street_side([nearer, alley, named], ORIGIN, PRINCETON)

    assert side == StreetSide(direction=(1, 0), road_url="https://roads.test/8")


def test_street_named_in_the_address_outranks_a_nearer_street() -> None:
    nearer = road(1, "residential", "Knox Road", [(-50, 12), (50, 12)])
    named = road(2, "residential", "Princeton Avenue", [(30, -50), (30, 50)])

    side = matching.street_side([nearer, named], ORIGIN, PRINCETON)

    assert side == StreetSide(
        direction=(1, 0), road_url="https://www.openstreetmap.org/way/2"
    )


def test_nearest_street_outranks_a_nearer_path_or_driveway() -> None:
    footway = road(1, "footway", None, [(-50, 5), (50, 5)])
    driveway = road(2, "service", None, [(8, -50), (8, 50)])
    street = road(3, "residential", "Knox Road", [(-50, -20), (50, -20)])

    side = matching.street_side([footway, driveway, street], ORIGIN, census=None)

    assert side == StreetSide(
        direction=(0, 1), road_url="https://www.openstreetmap.org/way/3"
    )


def test_a_path_gives_the_street_side_when_no_street_is_near() -> None:
    footway = road(1, "footway", None, [(-50, 5), (50, 5)])

    side = matching.street_side([footway], ORIGIN, census=None)

    assert side is not None
    assert side.direction == (0, -1)


def test_no_road_nearby_leaves_the_street_side_unknown() -> None:
    assert matching.street_side([], ORIGIN, PRINCETON) is None
