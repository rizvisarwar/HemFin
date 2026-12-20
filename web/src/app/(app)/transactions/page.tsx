import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { TransactionsView } from "@/components/transactions/transactions-view";
import { Skeleton } from "@/components/ui/skeleton";
import { isUuid } from "@/lib/finance/common";
import { parsePeriod, parseType } from "@/lib/transactions/transactions";

export const metadata: Metadata = { title: "Transactions" };

type Search = Promise<{ type?: string | string[]; period?: string | string[]; contract?: string | string[]; contract_id?: string | string[]; new?: string | string[] }>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function TransactionsContent({ searchParams }: { searchParams: Search }) {
  await connection(); // the search params are request-time data
  const params = await searchParams;
  const type = parseType(first(params.type));
  const period = parsePeriod(first(params.period));
  const contract = first(params.contract);
  const contractId = isUuid(contract) ? contract : "";
  // The 308 from `/expenses?contract_id=X` keeps its query (Next always forwards it): drop the stale name.
  if (first(params.contract_id) !== undefined) {
    const next = new URLSearchParams();
    if (type !== "all") next.set("type", type);
    if (period !== "month") next.set("period", period);
    if (contractId) next.set("contract", contractId);
    if (first(params.new) === "1") next.set("new", "1");
    redirect(`/transactions${next.size ? `?${next}` : ""}`);
  }
  // Keyed by what the address says, so a link to another view of this page (from a contract, say) starts fresh.
  return (
    <TransactionsView
      key={`${type}:${period}:${contractId}:${first(params.new) === "1"}`}
      initialType={type}
      initialPeriod={period}
      initialContractId={contractId}
      openNew={first(params.new) === "1"}
    />
  );
}

/**
 * Transactions (minimal-ui.md 10.2): spending and earnings in one list. `/expenses` and `/income`
 * redirect here (next.config.ts) with `?type=spending` or `?type=earnings`.
 */
export default function TransactionsPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<Skeleton className="h-32 w-full" aria-busy="true" />}>
      <TransactionsContent searchParams={searchParams} />
    </Suspense>
  );
}
