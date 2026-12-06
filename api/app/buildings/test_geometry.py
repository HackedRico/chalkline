import math

import pytest

from app.buildings.geometry import (
    DegenerateFootprint,
    distance_to_ring,
    localize,
    nearest_point_on_line,
    rectangle,
    signed_area,
    square_around,
    to_east_north,
    unit_xz,
)

LON, LAT = -76.93, 38.98
METERS_PER_DEGREE_LAT = 111_195.08


def offset(east_m: float, north_m: float) -> tuple[float, float]:
    lon_scale = math.cos(math.radians(LAT)) * METERS_PER_DEGREE_LAT
    return (LON + east_m / lon_scale, LAT + north_m / METERS_PER_DEGREE_LAT)


def map_view(ring: list[tuple[float, float]]) -> list[tuple[float, float]]:
    return [(x, -z) for x, z in ring]


SQUARE_NE_OF_POINT = [offset(0, 0), offset(10, 0), offset(10, 20), offset(0, 20)]


def test_footprint_origin_is_the_centroid() -> None:
    footprint = localize(SQUARE_NE_OF_POINT)

    assert footprint.lon == pytest.approx(offset(5, 10)[0], abs=1e-7)
    assert footprint.lat == pytest.approx(offset(5, 10)[1], abs=1e-7)
    assert sorted(footprint.ring) == [(-5, -10), (-5, 10), (5, -10), (5, 10)]
    assert footprint.area_m2 == pytest.approx(200, rel=1e-3)


def test_x_points_east_and_z_points_south() -> None:
    triangle = [offset(0, 0), offset(30, 0), offset(0, 30)]

    ring = localize(triangle).ring

    east_corner, north_corner = (20, 10), (-10, -20)
    assert east_corner in ring
    assert north_corner in ring


def test_ring_drops_the_repeated_closing_point() -> None:
    closed = [*SQUARE_NE_OF_POINT, SQUARE_NE_OF_POINT[0]]

    assert len(localize(closed).ring) == 4


@pytest.mark.parametrize("ring", [SQUARE_NE_OF_POINT, SQUARE_NE_OF_POINT[::-1]])
def test_ring_is_counterclockwise_seen_from_above(
    ring: list[tuple[float, float]],
) -> None:
    assert signed_area(map_view(localize(ring).ring)) > 0


def test_fallback_rectangle_is_centered_and_counterclockwise() -> None:
    ring = rectangle(12, 9)

    assert sorted(ring) == [(-6, -4.5), (-6, 4.5), (6, -4.5), (6, 4.5)]
    assert signed_area(map_view(ring)) > 0


def test_ring_without_area_is_rejected() -> None:
    with pytest.raises(DegenerateFootprint):
        localize([offset(0, 0), offset(10, 0), offset(20, 0)])


def test_distance_is_zero_inside_and_to_the_nearest_edge_outside() -> None:
    square = to_east_north(SQUARE_NE_OF_POINT, (LON, LAT))

    assert distance_to_ring((5, 5), square) == 0
    assert distance_to_ring((-3, 5), square) == pytest.approx(3, abs=0.01)


def test_nearest_point_on_a_line_lies_on_its_closest_segment() -> None:
    street = [(-20.0, -30.0), (-20.0, 30.0), (40.0, 30.0)]

    assert nearest_point_on_line((0, 0), street) == (-20, 0)
    assert nearest_point_on_line((0, 50), street) == (0, 30)
    assert nearest_point_on_line((60, 60), street) == (40, 30)


def test_unit_direction_has_x_east_and_z_south() -> None:
    assert unit_xz((-20, 0)) == (-1, 0)
    assert unit_xz((0, 15)) == (0, -1)
    assert unit_xz((3, -4)) == (0.6, 0.8)


def test_a_point_on_top_of_the_origin_has_no_direction() -> None:
    assert unit_xz((0.1, -0.1)) is None


def test_square_around_a_point_spans_its_side_in_meters() -> None:
    south_west, north_east = square_around((LON, LAT), 200)

    corners = to_east_north([south_west, north_east], (LON, LAT))
    assert corners[0] == pytest.approx((-100, -100))
    assert corners[1] == pytest.approx((100, 100))
