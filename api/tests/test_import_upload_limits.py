"""The analyse upload is capped before the body is read (no database needed)."""

from collections.abc import Iterator

from fastapi.testclient import TestClient

from hemfin.modules.imports import parsing, router

URL = "/api/v1/spaces/00000000-0000-4000-8000-000000000001/imports/analyze"


def test_declared_size_over_the_cap_is_413_before_auth(client: TestClient) -> None:
    big = b"a" * 1_000_001
    r = client.post(URL, files={"file": ("bank.csv", big, "text/csv")}, data={"ai_consent": "true"})
    assert r.status_code == 413
    assert r.headers["content-type"].startswith("application/problem+json")
    assert r.json()["code"] == "file_too_large"


def test_the_caps_are_100_kb_with_a_small_envelope() -> None:
    assert parsing.MAX_BYTES == 100_000
    assert router.MAX_REQUEST_BYTES == parsing.MAX_BYTES + 10_000  # nowhere near 1 MiB


def test_a_multipart_body_past_the_request_cap_is_413_before_auth(client: TestClient) -> None:
    # A real multipart request whose declared length is one byte past the request cap.
    probe = client.build_request(
        "POST",
        URL,
        files={"file": ("bank.csv", b"", "text/csv")},
        data={"ai_consent": "true"},
    )
    envelope = len(probe.read())
    big = b"a" * (router.MAX_REQUEST_BYTES - envelope + 1)
    r = client.post(URL, files={"file": ("bank.csv", big, "text/csv")}, data={"ai_consent": "true"})
    assert r.status_code == 413
    assert r.json()["code"] == "file_too_large"
    assert "100 KB" in r.json()["detail"]


def test_a_full_size_file_passes_the_request_cap(client: TestClient) -> None:
    # 100,000 bytes of file plus the envelope fits; the handler (not the middleware) does the
    # exact check on the file itself.
    big = b"a" * parsing.MAX_BYTES
    r = client.post(URL, files={"file": ("bank.csv", big, "text/csv")}, data={"ai_consent": "true"})
    assert r.status_code in (401, 503)


def test_body_without_content_length_is_411(client: TestClient) -> None:
    def chunks() -> Iterator[bytes]:
        yield b"--x--"

    r = client.post(URL, content=chunks(), headers={"content-type": "multipart/form-data"})
    assert r.status_code == 411
    assert r.json()["code"] == "length_required"


def test_small_upload_reaches_auth(client: TestClient) -> None:
    r = client.post(URL, files={"file": ("bank.csv", b"a;b\n", "text/csv")})
    assert r.status_code in (401, 503)  # past the size gate; no token or no auth config
