"""The verified-email gate relies on server-controlled token facts only."""

from uuid import uuid4

import pytest

from authkit import TestKey
from hemfin.core.security import TokenVerifier

SUB = uuid4()


@pytest.mark.parametrize(
    ("kwargs", "verified"),
    [
        ({"email_verified": None}, True),  # no top-level claim (Supabase omits it): Google only
        ({"email_verified": True}, True),
        ({"email_verified": False}, False),
        ({"email_verified": None, "extra_claims": {"is_anonymous": True}}, False),
        ({"email_verified": True, "extra_claims": {"is_anonymous": True}}, False),
        ({"email_verified": None, "extra_claims": {"is_anonymous": False}}, True),
        # user_metadata is user-writable, so it never changes the outcome either way.
        ({"email_verified": False, "user_metadata": {"email_verified": True}}, False),
        ({"email_verified": None, "user_metadata": {"email_verified": False}}, True),
        # Fail closed: anything but absent or exactly true is not verified.
        ({"email_verified": "false"}, False),
        ({"email_verified": "true"}, False),
        ({"email_verified": 1}, False),
        ({"email_verified": 0}, False),
    ],
)
async def test_email_verified_uses_server_controlled_facts_only(
    verifier: TokenVerifier, key: TestKey, kwargs: dict[str, object], verified: bool
) -> None:
    claims = await verifier.verify(key.token(SUB, "a@example.test", **kwargs))  # type: ignore[arg-type]
    assert claims.email_verified is verified


async def test_blank_email_is_not_verified(verifier: TokenVerifier, key: TestKey) -> None:
    claims = await verifier.verify(key.token(SUB, "   ", email_verified=None))
    assert claims.email_verified is False


GOOGLE_CLAIMS: dict[str, object] = {
    "app_metadata": {"provider": "google", "providers": ["google"]},
    "user_metadata": {"email_verified": True, "iss": "https://accounts.google.com"},
    "role": "authenticated",
    "is_anonymous": False,
}


@pytest.mark.parametrize("top_level_claim", [None, True])
async def test_google_sign_in_token_is_verified(
    verifier: TokenVerifier, key: TestKey, top_level_claim: bool | None
) -> None:
    """A Supabase token for a Google sign-in (the only provider, HEM-031) counts as verified.

    Supabase puts no top-level `email_verified` in the access token. The claims above are what it
    issues for Google: email present, provider google, not anonymous.
    """
    token = key.token(
        SUB, "a@example.test", email_verified=top_level_claim, extra_claims=GOOGLE_CLAIMS
    )
    claims = await verifier.verify(token)
    assert claims.email_verified is True


async def test_anonymous_token_is_not_verified_even_with_google_metadata(
    verifier: TokenVerifier, key: TestKey
) -> None:
    claims = await verifier.verify(
        key.token(
            SUB,
            "a@example.test",
            email_verified=None,
            extra_claims={**GOOGLE_CLAIMS, "is_anonymous": True},
        )
    )
    assert claims.email_verified is False
