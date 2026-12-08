from dataclasses import dataclass

import httpx
from pydantic import BaseModel, Field, TypeAdapter

from app.buildings.geometry import LonLat
from app.buildings.sources.common import (
    LineString,
    MultiLineString,
    NoAnswer,
    OtherGeometry,
    Source,
    arcgis_features_around,
    fetch,
    lines_of,
    parse,
)
from app.buildings.sources.openstreetmap import MIN_LINE_NODES

CENSUS_ROADS_URL = (
    "https://tigerweb.geo.census.gov/arcgis/rest/services"
    "/TIGERweb/Transportation/MapServer"
)
CENSUS_ROADS_TIMEOUT_S = 10.0
LOCAL_ROADS_LAYER = 8
SECONDARY_ROADS_LAYER = 6
PRIMARY_ROADS_LAYER = 2
CENSUS_ROAD_LAYERS = (LOCAL_ROADS_LAYER, SECONDARY_ROADS_LAYER, PRIMARY_ROADS_LAYER)
PRIMARY_ROAD = "S1100"
SECONDARY_ROAD = "S1200"
LOCAL_STREET = "S1400"
CENSUS_STREET_CLASSES = frozenset({PRIMARY_ROAD, SECONDARY_ROAD, LOCAL_STREET})
CENSUS_ROADS = Source("US Census TIGERweb roads", None, "Public domain")


@dataclass(frozen=True)
class CensusRoad:
    url: str
    line: list[LonLat]
    name: str
    is_street: bool


class _CensusRoadProperties(BaseModel):
    name: str | None = Field(default=None, alias="NAME")
    feature_class: str | None = Field(default=None, alias="MTFCC")


class _CensusRoadFeature(BaseModel):
    geometry: LineString | MultiLineString | OtherGeometry | None = None
    properties: _CensusRoadProperties


class _CensusRoadsResponse(BaseModel):
    features: list[_CensusRoadFeature]


_CENSUS_ROADS = TypeAdapter(_CensusRoadsResponse)


def census_roads(
    client: httpx.Client, lon: float, lat: float, radius_m: int
) -> list[CensusRoad] | NoAnswer:
    roads: list[CensusRoad] = []
    for layer in CENSUS_ROAD_LAYERS:
        layer_url = f"{CENSUS_ROADS_URL}/{layer}"
        request = client.build_request(
            "GET",
            f"{layer_url}/query",
            params=arcgis_features_around(lon, lat, radius_m, "NAME,MTFCC"),
            timeout=CENSUS_ROADS_TIMEOUT_S,
        )
        response = parse(
            _CENSUS_ROADS, fetch(client, request, CENSUS_ROADS), CENSUS_ROADS
        )
        if isinstance(response, NoAnswer):
            return response
        roads += [
            CensusRoad(
                url=layer_url,
                line=line,
                name=feature.properties.name or "",
                is_street=feature.properties.feature_class in CENSUS_STREET_CLASSES,
            )
            for feature in (response.features if response else [])
            for line in lines_of(feature.geometry)
            if len(line) >= MIN_LINE_NODES
        ]
    return roads
