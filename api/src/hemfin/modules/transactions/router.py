from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from hemfin.core.db import get_session
from hemfin.core.deps import SpaceAccess, require_space_member
from hemfin.core.errors import PROBLEM_JSON
from hemfin.core.pagination import MAX_LIMIT, CursorParam, Page
from hemfin.modules.transactions import service
from hemfin.modules.transactions.schemas import (
    TransactionKind,
    TransactionOut,
    TransactionSource,
)

router = APIRouter(prefix="/spaces/{space_id}/transactions", tags=["transactions"])

Session = Annotated[AsyncSession, Depends(get_session)]
Member = Annotated[SpaceAccess, Depends(require_space_member())]

PAGE_SIZE = 25

_P: dict[str, Any] = {"content": {PROBLEM_JSON: {}}}
_404: dict[int | str, dict[str, Any]] = {404: {"description": "Not a member", **_P}}
_422: dict[int | str, dict[str, Any]] = {422: {"description": "Validation error", **_P}}


@router.get(
    "",
    summary="List expenses and income entries as one list, newest first",
    description=(
        "Ordered by date, then creation time, then id, all descending. The cursor is opaque and "
        "stable while records are added. `category_id` and `contract_id` match expenses only, so "
        "they leave out income entries. An income entry has no category: its `category.name` is "
        "its source."
    ),
    responses={**_404, **_422},
)
async def list_transactions(
    access: Member,
    session: Session,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT, description="Page size.")] = PAGE_SIZE,
    cursor: CursorParam = None,
    month: Annotated[
        str | None,
        Query(pattern=r"^(19|20)\d\d-(0[1-9]|1[0-2])$", description="YYYY-MM."),
    ] = None,
    kind: TransactionKind | None = None,
    category_id: UUID | None = None,
    contract_id: UUID | None = None,
    source: TransactionSource | None = None,
) -> Page[TransactionOut]:
    items, nxt = await service.list_transactions_page(
        session,
        space_id=access.space_id,
        limit=limit,
        cursor=cursor,
        month=month,
        kind=kind,
        category_id=category_id,
        contract_id=contract_id,
        source=source,
    )
    return Page[TransactionOut](items=items, next_cursor=nxt)
