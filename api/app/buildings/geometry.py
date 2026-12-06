import math
from collections.abc import Sequence
from dataclasses import dataclass
from itertools import pairwise

EARTH_RADIUS_M = 6_371_008.8
METERS_PER_DEGREE = EARTH_RADIUS_M * math.pi / 180
MIN_DIRECTION_LENGTH_M = 0.5

type LonLat = tuple[float, float]
type EastNorth = tuple[float, float]
type XZ = tuple[float, float]


class DegenerateFootprint(ValueError):
    pass


@dataclass(frozen=True)
class LocalFootprint:
    lat: float
    lon: float
    ring: list[XZ]
    area_m2: float


def to_east_north(points: Sequence[LonLat], origin: LonLat) -> list[EastNorth]:
    origin_lon, origin_lat = origin
    lon_scale = math.cos(math.radians(origin_lat)) * METERS_PER_DEGREE
    return [
        ((lon - origin_lon) * lon_scale, (lat - origin_lat) * METERS_PER_DEGREE)
        for lon, lat in points
    ]


def to_lon_lat(point: EastNorth, origin: LonLat) -> LonLat:
    origin_lon, origin_lat = origin
    lon_scale = math.cos(math.radians(origin_lat)) * METERS_PER_DEGREE
    east, north = point
    return (origin_lon + east / lon_scale, origin_lat + north / METERS_PER_DEGREE)


def signed_area(ring: Sequence[EastNorth]) -> float:
    return sum(_cross(a, b) for a, b in _edges(ring)) / 2


def localize(ring: Sequence[LonLat]) -> LocalFootprint:
    open_ring = _without_closing_point(ring)
    if len(open_ring) < 3:
        raise DegenerateFootprint("A footprint needs three corners.")
    reference = average_point(open_ring)
    projected = to_east_north(open_ring, reference)
    area = signed_area(projected)
    if math.isclose(area, 0, abs_tol=1e-6):
        raise DegenerateFootprint("A footprint needs a nonzero area.")
    centroid = _centroid(projected, area)
    centered = [(east - centroid[0], north - centroid[1]) for east, north in projected]
    counterclockwise = centered if area > 0 else centered[::-1]
    lon, lat = to_lon_lat(centroid, reference)
    return LocalFootprint(
        lat=lat,
        lon=lon,
        ring=[to_xz(point) for point in counterclockwise],
        area_m2=abs(area),
    )


def average_point(ring: Sequence[LonLat]) -> LonLat:
    return (
        sum(lon for lon, _ in ring) / len(ring),
        sum(lat for _, lat in ring) / len(ring),
    )


def ring_contains(ring: Sequence[EastNorth], point: EastNorth) -> bool:
    x, y = point
    inside = False
    for (x1, y1), (x2, y2) in _edges(ring):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            inside = not inside
    return inside


def rectangle(width_m: float, depth_m: float) -> list[XZ]:
    half_width, half_depth = width_m / 2, depth_m / 2
    corners = [
        (-half_width, -half_depth),
        (half_width, -half_depth),
        (half_width, half_depth),
        (-half_width, half_depth),
    ]
    return [to_xz(corner) for corner in corners]


def to_xz(point: EastNorth) -> XZ:
    east, north = point
    return (round(east, 2), round(-north, 2))


def distance_to_ring(point: EastNorth, ring: Sequence[EastNorth]) -> float:
    if ring_contains(ring, point):
        return 0.0
    return min(
        math.dist(point, _nearest_on_segment(point, a, b)) for a, b in _edges(ring)
    )


def nearest_point_on_line(point: EastNorth, line: Sequence[EastNorth]) -> EastNorth:
    return min(
        (_nearest_on_segment(point, a, b) for a, b in pairwise(line)),
        key=lambda candidate: math.dist(point, candidate),
    )


def unit_xz(vector: EastNorth) -> XZ | None:
    east, north = vector
    length = math.hypot(east, north)
    if length < MIN_DIRECTION_LENGTH_M:
        return None
    return (round(east / length, 4), round(-north / length, 4))


def square_around(center: LonLat, side_m: float) -> tuple[LonLat, LonLat]:
    half = side_m / 2
    return (to_lon_lat((-half, -half), center), to_lon_lat((half, half), center))


def _without_closing_point(ring: Sequence[LonLat]) -> list[LonLat]:
    points = list(ring)
    if len(points) > 1 and points[0] == points[-1]:
        return points[:-1]
    return points


def _edges(ring: Sequence[EastNorth]) -> list[tuple[EastNorth, EastNorth]]:
    return [(ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))]


def _cross(a: EastNorth, b: EastNorth) -> float:
    return a[0] * b[1] - b[0] * a[1]


def _centroid(ring: Sequence[EastNorth], area: float) -> EastNorth:
    east = sum((a[0] + b[0]) * _cross(a, b) for a, b in _edges(ring))
    north = sum((a[1] + b[1]) * _cross(a, b) for a, b in _edges(ring))
    return (east / (6 * area), north / (6 * area))


def _nearest_on_segment(point: EastNorth, a: EastNorth, b: EastNorth) -> EastNorth:
    dx, dy = b[0] - a[0], b[1] - a[1]
    length_squared = dx * dx + dy * dy
    if length_squared == 0:
        return a
    t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length_squared
    t = min(1.0, max(0.0, t))
    return (a[0] + t * dx, a[1] + t * dy)
