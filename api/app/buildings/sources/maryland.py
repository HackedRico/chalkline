import logging
import re
from dataclasses import dataclass

import httpx
from pydantic import BaseModel, Field, TypeAdapter

from app.buildings.sources.census import CensusMatch
from app.buildings.sources.common import NoAnswer, Source, fetch, parse, positive_int

logger = logging.getLogger(__name__)

FIVE_DIGIT_ZIP = re.compile(r"[0-9]{5}")
MARYLAND_URL = "https://opendata.maryland.gov/resource/ed4q-f8tm.json"
MARYLAND_TIMEOUT_S = 15.0
MD_NUMBER = "premise_address_number_mdp_field_premsnum_sdat_field_20"
MD_STREET = "premise_address_name_mdp_field_premsnam_sdat_field_23"
MD_ZIP = "premise_address_zip_code_mdp_field_premzip_sdat_field_26"
MD_YEAR_BUILT = "c_a_m_a_system_data_year_built_yyyy_mdp_field_yearblt_sdat_field_235"
MD_AREA = "c_a_m_a_system_data_structure_area_sq_ft_mdp_field_sqftstrc_sdat_field_241"
MD_STYLE = (
    "additional_c_a_m_a_data_building_style_code_and_description"
    "_mdp_field_strustyl_descstyl_sdat_field_264"
)
MD_STORIES = re.compile(r"^STRY\b.*?(\d+)( 1/2)? Story")
MD_DWELLING_PREFIX = "STRY"
MARYLAND = Source(
    "Maryland Real Property Assessments",
    "https://opendata.maryland.gov/d/ed4q-f8tm",
    "Public domain",
)


@dataclass(frozen=True)
class Assessment:
    year_built: int | None
    living_area_sqft: int | None
    levels: int | None
    is_dwelling: bool


class _MarylandRecord(BaseModel):
    year_built: str = Field(default="0", alias=MD_YEAR_BUILT)
    area: str = Field(default="0", alias=MD_AREA)
    style: str = Field(default="", alias=MD_STYLE)


_MARYLAND = TypeAdapter(list[_MarylandRecord])


def maryland_assessment(
    client: httpx.Client, match: CensusMatch
) -> Assessment | None | NoAnswer:
    if (
        match.state != "MD"
        or not match.house_number.isdigit()
        or not FIVE_DIGIT_ZIP.fullmatch(match.zip_code)
    ):
        return None
    street = match.street_name.replace("'", "''")
    params = {
        "$select": f"{MD_YEAR_BUILT},{MD_AREA},{MD_STYLE}",
        "$where": (
            f"{MD_NUMBER}='{int(match.house_number):05d}' "
            f"AND {MD_STREET}='{street}' AND {MD_ZIP}='{match.zip_code}'"
        ),
        "$limit": "2",
    }
    request = client.build_request(
        "GET", MARYLAND_URL, params=params, timeout=MARYLAND_TIMEOUT_S
    )
    records = parse(_MARYLAND, fetch(client, request, MARYLAND), MARYLAND)
    if isinstance(records, NoAnswer):
        return records
    if not records:
        return None
    if len(records) > 1:
        logger.warning(
            "Maryland real property has several records for %s, skipping it.",
            match.address,
        )
        return None
    record = records[0]
    stories = MD_STORIES.match(record.style)
    return Assessment(
        year_built=positive_int(record.year_built),
        living_area_sqft=positive_int(record.area),
        levels=int(stories[1]) + (1 if stories[2] else 0) if stories else None,
        is_dwelling=record.style.startswith(MD_DWELLING_PREFIX),
    )
