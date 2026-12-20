import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ExpensesView } from "@/components/expenses/expenses-view";
import { IncomeView } from "@/components/income/income-view";
import { TypeSwitch } from "@/components/transactions/type-switch";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Transactions" };

async function TransactionsContent({ searchParams }: { searchParams: Promise<{ type?: string | string[] }> }) {
  await connection(); // the search params are request-time data
  const { type } = await searchParams;
  const earnings = type === "earnings";
  return (
    <>
      <TypeSwitch value={earnings ? "earnings" : "spending"} />
      {earnings ? <IncomeView /> : <ExpensesView />}
    </>
  );
}

/**
 * TEMPORARY (HEM-035). The merged Transactions list is built in HEM-036. Until then this route shows
 * the existing Expenses list (`?type=spending`, the default) or the Income list (`?type=earnings`),
 * so the Transactions nav item and the redirects from /expenses and /income land somewhere real
 * without a redirect loop. HEM-036 replaces this file.
 */
export default function TransactionsPage({ searchParams }: { searchParams: Promise<{ type?: string | string[] }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-32 w-full" aria-busy="true" />}>
      <TransactionsContent searchParams={searchParams} />
    </Suspense>
  );
}
