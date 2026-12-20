import { call } from "@/lib/finance/client";
import { todayIso } from "@/lib/finance/common";
import { filtersToQuery, PAGE_SIZE, type TransactionFilters, type TransactionResponse } from "./transactions";

export interface TransactionPage {
  items: TransactionResponse[];
  next_cursor?: string | null;
}

/** One page of a space's expenses and income entries as one list, newest first (cursor pagination). */
export function listTransactions(spaceId: string, cursor: string | undefined, filters: TransactionFilters) {
  return call<TransactionPage>((api) =>
    api.GET("/api/v1/spaces/{space_id}/transactions", {
      params: { path: { space_id: spaceId }, query: { ...filtersToQuery(filters, todayIso()), limit: PAGE_SIZE, cursor } },
    }),
  );
}

/** True when the space has at least one transaction, in any month (tells "nothing yet" from "nothing matches"). */
export async function hasTransactions(spaceId: string) {
  const res = await call<TransactionPage>((api) =>
    api.GET("/api/v1/spaces/{space_id}/transactions", { params: { path: { space_id: spaceId }, query: { limit: 1 } } }),
  );
  return res.ok ? res.data.items.length > 0 : null;
}
