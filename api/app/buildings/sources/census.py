from dataclasses import dataclass

import httpx
from pydantic import BaseModel, Field, TypeAdapter

from app.buildings.sources.common import AddressMatch, NoAnswer, Source, fetch, parse

CENSUS_URL = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress"
CENSUS_TIMEOUT_S = 15.0
CENSUS = Source(
    "US Census Geocoder", "https://geocoding.geo.census.gov", "Public domain"
)


@dataclass(frozen=True)
class CensusMatch(AddressMatch):
    house_number: str
    street_name: str
    zip_code: str
    state: str


class _CensusCoordinates(BaseModel):
    x: float
    y: float


class _CensusComponents(BaseModel):
    street_name: str = Field(alias="streetName")
    zip: str
    state: str


class _CensusAddressMatch(BaseModel):
    matched_address: str = Field(alias="matchedAddress")
    coordinates: _CensusCoordinates
    components: _CensusComponents = Field(alias="addressComponents")


class _CensusResult(BaseModel):
    address_matches: list[_CensusAddressMatch] = Field(alias="addressMatches")


class _CensusResponse(BaseModel):
    result: _CensusResult


_CENSUS = TypeAdapter(_CensusResponse)


def census_match(client: httpx.Client, address: str) -> CensusMatch | None | NoAnswer:
    params = {
        "address": address,
        "benchmark": "Public_AR_Current",
        "format": "json",
    }
    request = client.build_request(
        "GET", CENSUS_URL, params=params, timeout=CENSUS_TIMEOUT_S
    )
    response = parse(_CENSUS, fetch(client, request, CENSUS), CENSUS)
    if isinstance(response, NoAnswer):
        return response
    if response is None or not response.result.address_matches:
        return None
    match = response.result.address_matches[0]
    return CensusMatch(
        address=match.matched_address,
        lon=match.coordinates.x,
        lat=match.coordinates.y,
        house_number=match.matched_address.split(" ", 1)[0],
        street_name=match.components.street_name,
        zip_code=match.components.zip,
        state=match.components.state,
    )
