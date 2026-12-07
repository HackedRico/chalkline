import re
from dataclasses import dataclass

import httpx
from pydantic import BaseModel, Field, TypeAdapter

from app.buildings.geometry import LonLat
from app.buildings.sources.common import (
    MIN_CLOSED_WAY_NODES,
    MultiPolygon,
    NoAnswer,
    OtherGeometry,
    Polygon,
    Source,
    arcgis_features_around,
    fetch,
    outer_ring,
    parse,
)

USA_STRUCTURES_URL = (
    "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services"
    "/USA_Structures_View/FeatureServer/0/query"
)
USA_STRUCTURES_TIMEOUT_S = 15.0
USA_STRUCTURES_FIELDS = "PROP_ADDR,OCC_CLS,PRIM_OCC,HEIGHT"
HOUSE_NUMBER = re.compile(r"[0-9A-Za-z-]+")
RESIDENTIAL = "Residential"
UNCLASSIFIED = "Unclassified"
MANUFACTURED_HOME = "Manufactured Home"
HOUSE_OCCUPANCIES = frozenset({"Single Family Dwelling", MANUFACTURED_HOME})
HALL_OCCUPANCY_CLASSES = frozenset(
    {"Assembly", "Industrial", "Agriculture", "Utility and Misc"}
)
HALL_OCCUPANCIES = frozenset({"Wholesale Trade"})
USA_STRUCTURES = Source(
    "FEMA and ORNL USA Structures",
    "https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24",
    "CC BY 4.0",
)


@dataclass(frozen=True)
class Structure:
    ring: list[LonLat]
    address: str | None
    occupancy_class: str | None
    occupancy: str | None
    height_m: float | None


class _StructureProperties(BaseModel):
    address: str | None = Field(default=None, alias="PROP_ADDR")
    occupancy_class: str | None = Field(default=None, alias="OCC_CLS")
    occupancy: str | None = Field(default=None, alias="PRIM_OCC")
    height: float | None = Field(default=None, alias="HEIGHT")


class _StructureFeature(BaseModel):
    geometry: Polygon | MultiPolygon | OtherGeometry | None = None
    properties: _StructureProperties


class _StructuresResponse(BaseModel):
    features: list[_StructureFeature]


_STRUCTURES = TypeAdapter(_StructuresResponse)


def usa_structures(
    client: httpx.Client,
    lon: float,
    lat: float,
    radius_m: int,
    house_number: str | None = None,
) -> list[Structure] | NoAnswer:
    params = arcgis_features_around(lon, lat, radius_m, USA_STRUCTURES_FIELDS)
    if house_number is not None:
        if not HOUSE_NUMBER.fullmatch(house_number):
            return []
        params["where"] = f"PROP_ADDR LIKE '{house_number} %'"
    request = client.build_request(
        "GET", USA_STRUCTURES_URL, params=params, timeout=USA_STRUCTURES_TIMEOUT_S
    )
    response = parse(
        _STRUCTURES, fetch(client, request, USA_STRUCTURES), USA_STRUCTURES
    )
    if isinstance(response, NoAnswer):
        return response
    if response is None:
        return []
    return [
        Structure(
            ring=ring,
            address=feature.properties.address,
            occupancy_class=feature.properties.occupancy_class,
            occupancy=feature.properties.occupancy,
            height_m=feature.properties.height,
        )
        for feature in response.features
        if (ring := outer_ring(feature.geometry)) is not None
        and len(ring) >= MIN_CLOSED_WAY_NODES
    ]
