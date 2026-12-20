"""The closed category list of the analysis report (docs/design/minimal-ui.md section 11.6) and
how each entry relates to a space's seeded categories.

The AI may only pick a key from this list; anything else is replaced by a deterministic
fallback (see `fallback_key`).
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class ReportCategoryDef:
    key: str
    name: str
    kind: str  # expense | income
    # Key of the nearest seeded (system) category, or None when nothing is close. In that case
    # saving creates a category with this entry's own name in the space, so the name is kept.
    seeded_key: str | None


REPORT_CATEGORIES: tuple[ReportCategoryDef, ...] = (
    ReportCategoryDef("groceries", "Grocery shopping", "expense", "food"),
    ReportCategoryDef("medical", "Medical", "expense", "health"),
    ReportCategoryDef("transport", "Public transport", "expense", "transport"),
    ReportCategoryDef("fuel", "Gas and petrol", "expense", "transport"),
    ReportCategoryDef("housing", "Housing", "expense", "housing"),
    ReportCategoryDef("utilities", "Utilities", "expense", "utility"),
    ReportCategoryDef("insurance", "Insurance", "expense", "insurance"),
    ReportCategoryDef("subscriptions", "Subscriptions", "expense", "subscription"),
    ReportCategoryDef("dining", "Dining out", "expense", "food"),
    ReportCategoryDef("shopping", "Shopping", "expense", None),
    ReportCategoryDef("leisure", "Leisure", "expense", None),
    ReportCategoryDef("other", "Other", "expense", "other"),
    ReportCategoryDef("salary", "Salary", "income", "income.salary"),
    ReportCategoryDef("benefits", "Benefits", "income", None),
    ReportCategoryDef("business", "Business income", "income", "income.business"),
    ReportCategoryDef("refunds", "Refunds", "income", None),
    ReportCategoryDef("other_income", "Other earnings", "income", "income.other"),
)

BY_KEY: dict[str, ReportCategoryDef] = {c.key: c for c in REPORT_CATEGORIES}
DEFAULT_KEY = {"expense": "other", "income": "other_income"}


# Seeded category key (or its parent) to the nearest report key, for rows where the AI gave no
# valid report category. Seeded keys with no close report entry fall to the kind's "other".
_FROM_SEEDED = {
    "food": "groceries",
    "health": "medical",
    "transport": "transport",
    "housing": "housing",
    "utility": "utilities",
    "insurance": "insurance",
    "subscription": "subscriptions",
    "membership": "leisure",
    "income.salary": "salary",
    "income.business": "business",
}


def fallback_key(kind: str, seeded_key: str | None) -> str:
    """The report key for a row whose AI report category is missing or invalid."""
    if seeded_key:
        root = seeded_key if seeded_key.startswith("income.") else seeded_key.split(".")[0]
        found = _FROM_SEEDED.get(root)
        if found and BY_KEY[found].kind == kind:
            return found
    return DEFAULT_KEY[kind]
