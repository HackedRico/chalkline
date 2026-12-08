import logging

import httpx

from app.buildings.geometry import LonLat
from app.buildings.sources.common import NoAnswer, Source, send
from app.shared.media import JPEG

logger = logging.getLogger(__name__)

NAIP_URL = (
    "https://imagery.nationalmap.gov/arcgis/rest/services"
    "/USGSNAIPImagery/ImageServer/exportImage"
)
NAIP_TIMEOUT_S = 15.0
NAIP = Source(
    "USGS, USDA, The National Map: Orthoimagery",
    "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer",
    "Public domain",
)


def naip_aerial(
    client: httpx.Client, south_west: LonLat, north_east: LonLat, size_px: int
) -> bytes | NoAnswer:
    corners = (*south_west, *north_east)
    params = {
        "bbox": ",".join(f"{degrees:.7f}" for degrees in corners),
        "bboxSR": "4326",
        "imageSR": "4326",
        "size": f"{size_px},{size_px}",
        "format": "jpg",
        "interpolation": "RSP_CubicConvolution",
        "f": "image",
    }
    request = client.build_request(
        "GET", NAIP_URL, params=params, timeout=NAIP_TIMEOUT_S
    )
    response = send(client, request, NAIP)
    if isinstance(response, NoAnswer):
        return response
    content_type = response.headers.get("content-type", "")
    if response.is_error or not content_type.startswith(JPEG):
        logger.warning(
            "USGS NAIP sent %s %s, not a photo, skipping it.",
            response.status_code,
            content_type,
        )
        return NoAnswer(NAIP.name)
    return response.content
