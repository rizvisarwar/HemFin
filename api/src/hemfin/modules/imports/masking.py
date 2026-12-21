"""Data minimisation for bank text (HEM-029).

`mask_text` is the single masking rule. It runs before any text goes to the AI service and on
every `original_description` the API returns, so the API never returns more than the AI was
allowed to see. It hides email addresses, IBAN-like strings, card-style digit groups and any
run of 6 or more digits (account, card and personal numbers).
"""

import re

_EMAIL = re.compile(r"[^\s@<>()\[\]\",;:]+@[^\s@<>()\[\]\",;:]+\.[^\s@<>()\[\]\",;:]+")
# Two letters, two check digits, then 3 to 8 groups of 3-4 letters or digits (bounded repeat).
_IBAN = re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{3,4}){3,8}\b")
# Card numbers printed as groups of four.
_CARD = re.compile(r"\b\d{4}(?:[ \-]\d{4}){2,}\b")
# Digit groups separated by single spaces ("070 123 45 67"): masked when they hold 9 or more
# digits in total. Dashes are left alone so dates such as 2026-01-15 stay readable.
_SPACED = re.compile(r"(?<!\d)\d{1,4}(?: \d{1,4})+(?!\d)")
_DIGITS = re.compile(r"\d{6,}")
# A compact date (20260115) must stay readable in the layout sample, or the model could not
# tell the date format. Plausible dates only; this is not applied to descriptions.
_COMPACT_DATE = re.compile(r"(?<!\d)(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?!\d)")

_LEADING_FORMULA = "=+-@\t\r\n "
_CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f]")
_SPACES = re.compile(r"\s+")

EMAIL_TOKEN = "[email]"
IBAN_TOKEN = "[iban]"
NUMBER_TOKEN = "[number]"


def _mask_if_long(m: re.Match[str]) -> str:
    digits = sum(c.isdigit() for c in m.group(0))
    return NUMBER_TOKEN if digits >= 9 else m.group(0)


def mask_text(text: str) -> str:
    text = _EMAIL.sub(EMAIL_TOKEN, text)
    text = _IBAN.sub(IBAN_TOKEN, text)
    text = _CARD.sub(NUMBER_TOKEN, text)
    text = _SPACED.sub(_mask_if_long, text)
    return _DIGITS.sub(NUMBER_TOKEN, text)


def mask_layout_line(line: str) -> str:
    """Mask a raw file line for the layout call, keeping compact dates intact."""
    kept: list[str] = []

    def _keep(m: re.Match[str]) -> str:
        kept.append(m.group(0))
        return f"\x00{len(kept) - 1}\x00"

    protected = _COMPACT_DATE.sub(_keep, line)
    masked = mask_text(protected)
    return re.sub(r"\x00(\d+)\x00", lambda m: kept[int(m.group(1))], masked)


def clean_text(raw: str, max_len: int) -> str:
    """Printable, single-spaced text without a leading formula character.

    A spreadsheet would run a cell that starts with = + - @ as a formula (CSV injection), so
    those characters are dropped from the front. Nothing here is ever evaluated.
    """
    text = _CONTROL.sub(" ", raw[: max_len * 4])
    text = _SPACES.sub(" ", text).strip()
    text = text.lstrip(_LEADING_FORMULA)
    return text[:max_len].strip()


def safe_description(raw: str, max_len: int = 120) -> str:
    """Clean, then mask, then cut to `max_len`. Cutting last means a digit run can never be
    split into short pieces that slip past the mask."""
    cleaned = clean_text(raw, 400)
    masked = mask_text(cleaned)
    return masked[:max_len].strip()
