import pytest

from chalkline_mcp.server import InsecureApiUrl, checked_api_url


@pytest.mark.parametrize(
    "url",
    [
        "https://chalkline.example.com",
        "http://localhost:8000",
        "http://127.0.0.1:8010",
        "http://[::1]:8000",
    ],
)
def test_an_https_or_local_api_url_is_accepted(url: str) -> None:
    assert checked_api_url(url) == url


@pytest.mark.parametrize(
    "url", ["http://chalkline.example.com", "http://192.168.1.20:8000"]
)
def test_a_plain_http_url_to_another_machine_is_refused(url: str) -> None:
    with pytest.raises(InsecureApiUrl, match="Use an https URL"):
        checked_api_url(url)
