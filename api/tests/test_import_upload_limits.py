"""The analyse upload is capped before the body is read (no database needed)."""

from collections.abc import Iterator

from fastapi.testclient import TestClient

URL = "/api/v1/spaces/00000000-0000-4000-8000-000000000001/imports/analyze"


def test_declared_size_over_the_cap_is_413_before_auth(client: TestClient) -> None:
    big = b"a" * (2 * 1024 * 1024 + 70 * 1024)
    r = client.post(URL, files={"file": ("bank.csv", big, "text/csv")}, data={"ai_consent": "true"})
    assert r.status_code == 413
    assert r.headers["content-type"].startswith("application/problem+json")
    assert r.json()["code"] == "file_too_large"


def test_body_without_content_length_is_411(client: TestClient) -> None:
    def chunks() -> Iterator[bytes]:
        yield b"--x--"

    r = client.post(URL, content=chunks(), headers={"content-type": "multipart/form-data"})
    assert r.status_code == 411
    assert r.json()["code"] == "length_required"


def test_small_upload_reaches_auth(client: TestClient) -> None:
    r = client.post(URL, files={"file": ("bank.csv", b"a;b\n", "text/csv")})
    assert r.status_code in (401, 503)  # past the size gate; no token or no auth config
