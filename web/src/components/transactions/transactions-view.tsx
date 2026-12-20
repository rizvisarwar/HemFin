"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, ChevronDown, X } from "lucide-react";
import { AppPageHeader } from "@/components/layout/app-page-header";
import { useActiveSpace } from "@/components/layout/app-shell-client";
import { contractLabel, ListSkeleton, useReferenceData, useToday } from "@/components/finance/finance-parts";
import { ExpenseFormDialog } from "@/components/expenses/expense-form-dialog";
import { EntryFormDialog } from "@/components/income/entry-form-dialog";
import { Button } from "@/components/ui/button";
import { CategorySelect } from "@/components/ui/category-select";
import { CheckboxRow } from "@/components/ui/checkbox-row";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/form-message";
import { NativeSelect } from "@/components/ui/native-select";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { categoryGroups } from "@/lib/finance/common";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useListHeading } from "@/lib/hooks/use-list-heading";
import { usePagedList } from "@/lib/hooks/use-paged-list";
import { hasTransactions, listTransactions } from "@/lib/transactions/client";
import {
  clearedFilters,
  defaultFilters,
  filterButtonLabel,
  isEarning,
  isFiltered,
  PAGE_SIZE,
  periodOptionsFor,
  toEntryDraft,
  toExpenseDraft,
  TYPE_OPTIONS,
  type TransactionResponse,
  type TypeFilter,
} from "@/lib/transactions/transactions";
import { cn } from "@/lib/utils";
import { AddMenu, type AddChoice } from "./add-menu";
import { TransactionList } from "./transaction-list";

export interface TransactionsViewProps {
  /** From `?type=` (the redirects from /expenses and /income set it). */
  initialType: TypeFilter;
  /** From `?contract=`: the contract page's "Expenses for this contract" link. */
  initialContractId: string;
  /** From `?new=1`: open the add dialog for the type at once. */
  openNew: boolean;
}

/**
 * The merged Transactions list of the active space (minimal-ui.md 10.2): spending and earnings in one
 * newest-first list. Keyed by the space id, so switching space starts from the defaults.
 */
export function TransactionsView(props: TransactionsViewProps) {
  const space = useActiveSpace();
  return <SpaceTransactions key={space.id} {...props} spaceId={space.id} household={space.type === "household"} />;
}

/** One of the two dialogs: open or not, a new `key` each time it opens (so its fields start fresh), and the row being edited. */
type Slot = { open: boolean; key: number; record: TransactionResponse | null };

function SpaceTransactions({
  spaceId,
  household,
  initialType,
  initialContractId,
  openNew,
}: TransactionsViewProps & { spaceId: string; household: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const hydrated = useHydrated();
  const today = useToday();
  const ref = useReferenceData(spaceId, household, { contracts: true, sources: true });
  const initial = React.useMemo(() => defaultFilters(today, initialType, initialContractId), [today, initialType, initialContractId]);
  const { filters, list, applyFilters, refresh, loadMore, moreBusy, moreError } = usePagedList(spaceId, initial, listTransactions);
  const [spending, setSpending] = React.useState<Slot>({ open: openNew && initialType === "spending", key: 0, record: null });
  const [earnings, setEarnings] = React.useState<Slot>({ open: openNew && initialType === "earnings", key: 0, record: null });
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [probe, setProbe] = React.useState<{ list: unknown; any: boolean } | null>(null);
  const { ref: heading } = useListHeading();
  // Set after any save or delete, and after opening a dialog from the Add menu: the row or the menu
  // item that opened the dialog may be gone, so when the dialog closes focus goes to the list heading.
  const focusAfterClose = React.useRef(false);
  const finalFocus = React.useCallback(() => {
    if (!focusAfterClose.current) return null;
    focusAfterClose.current = false;
    return heading.current;
  }, [heading]);

  const items = list.status === "ready" ? list.items : [];
  const empty = list.status === "ready" && items.length === 0;

  // An empty list is either a space with nothing in it yet, or filters that match nothing. One cheap
  // probe (a single row, any month) tells them apart. It runs again after a change of the list.
  React.useEffect(() => {
    if (!empty) return;
    let live = true;
    hasTransactions(spaceId).then((any) => {
      if (live) setProbe({ list, any: any ?? true });
    });
    return () => {
      live = false;
    };
  }, [empty, spaceId, list]);
  const anyRecords = probe && probe.list === list ? probe.any : null;
  const nothingYet = empty && anyRecords === false;

  const groups = React.useMemo(() => categoryGroups(ref.categories, "id"), [ref.categories]);
  const periods = periodOptionsFor(today, filters.month);

  function setType(type: TypeFilter) {
    applyFilters({ ...filters, type });
    syncUrl({ type, contract: filters.contract_id });
  }

  function openForm(record: TransactionResponse | null, kind: "spending" | "earnings", fromMenu = false) {
    if (fromMenu) focusAfterClose.current = true;
    const next = (s: Slot): Slot => ({ open: true, key: s.key + 1, record });
    if (kind === "spending") setSpending(next);
    else setEarnings(next);
  }

  function choose(choice: AddChoice) {
    if (choice === "contract") router.push("/contracts?new=1");
    else openForm(null, choice, true);
  }

  function closeForm(kind: "spending" | "earnings") {
    const close = (s: Slot): Slot => ({ ...s, open: false });
    if (kind === "spending") setSpending(close);
    else setEarnings(close);
    if (new URLSearchParams(window.location.search).has("new")) syncUrl({ type: filters.type, contract: filters.contract_id });
  }

  const addMenu = nothingYet ? undefined : <AddMenu disabled={!hydrated} onChoose={choose} />;
  const edit = (t: TransactionResponse) => openForm(t, isEarning(t) ? "earnings" : "spending");

  const contractChip = filters.contract_id ? (contractLabel(ref, filters.contract_id) || "Contract") : "";
  const categoryChip = filters.category_id ? (ref.categories.find((c) => c.id === filters.category_id)?.name ?? "Category") : "";

  return (
    <>
      <AppPageHeader
        title="Transactions"
        primaryAction={addMenu}
        // The "Upload a file" link arrives with the bank file flow (HEM-034): it goes here as a
        // secondary action, a text-style button under "Add" on a phone and beside it from md up
        // (minimal-ui.md 10.2), to `/transactions/import`. Nothing is shown until that page exists.
        // secondaryActions={<Link href="/transactions/import">Upload a file</Link>}
      />
      <h2 ref={heading} tabIndex={-1} className="sr-only outline-none">
        Your transactions
      </h2>

      <p className="sr-only" role="status" aria-live="polite" data-testid="result-count">
        {list.status === "ready" ? `${items.length} ${items.length === 1 ? "transaction" : "transactions"} shown${list.next ? ", more available" : ""}` : ""}
      </p>

      {nothingYet ? null : (
        <div className="mb-4 space-y-3">
          <div className="md:flex md:items-center md:justify-between md:gap-4">
            <Segmented
              label="Transaction type"
              options={TYPE_OPTIONS}
              value={filters.type}
              onValueChange={setType}
              className="md:max-w-sm"
            />
            <div className="mt-3 flex items-center gap-3 md:mt-0">
              <NativeSelect
                aria-label="Period"
                name="month"
                value={filters.month}
                onChange={(e) => applyFilters({ ...filters, month: e.target.value })}
                className="min-w-0 md:w-56"
                data-testid="period"
              >
                {periods.map((o) => (
                  <option key={o.value || "all"} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
              <Button
                type="button"
                variant="ghost"
                className="shrink-0"
                aria-expanded={filterOpen}
                aria-controls="transaction-filters"
                onClick={() => setFilterOpen((o) => !o)}
                data-testid="filter-toggle"
              >
                {filterButtonLabel(filters)}
                <ChevronDown aria-hidden="true" className={cn("transition-transform", filterOpen && "rotate-180")} />
              </Button>
            </div>
          </div>

          <div id="transaction-filters" hidden={!filterOpen} className="space-y-1 pl-4" data-testid="filters">
            <CategorySelect
              id="filter-category"
              name="category_id"
              label="Category"
              groups={groups}
              value={filters.category_id}
              onValueChange={(category_id) => applyFilters({ ...filters, category_id })}
              emptyLabel="All categories"
              hint="Matches spending only."
            />
            <CheckboxRow
              id="filter-imported"
              name="imported"
              label="Imported only"
              checked={filters.imported}
              onCheckedChange={(imported) => applyFilters({ ...filters, imported })}
            />
          </div>

          {categoryChip || filters.imported || contractChip ? (
            <ul className="flex flex-wrap gap-2" aria-label="Active filters" data-testid="chips">
              {categoryChip ? <Chip label={categoryChip} onRemove={() => applyFilters({ ...filters, category_id: "" })} /> : null}
              {filters.imported ? <Chip label="Imported only" onRemove={() => applyFilters({ ...filters, imported: false })} /> : null}
              {contractChip ? (
                <Chip
                  label={contractChip}
                  testId="contract-chip"
                  onRemove={() => {
                    applyFilters({ ...filters, contract_id: "" });
                    syncUrl({ type: filters.type, contract: "" });
                  }}
                />
              ) : null}
            </ul>
          ) : null}
        </div>
      )}

      {list.status === "error" ? (
        <div data-testid="transactions-error">
          <FormMessage kind="error">We could not load your transactions just now.</FormMessage>
          <Button type="button" variant="outline" className="mt-3" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : list.status === "loading" || (empty && anyRecords === null) ? (
        <ListSkeleton label="Loading transactions" testId="transactions-loading" cardClass="h-14" />
      ) : nothingYet ? (
        <div data-testid="transactions-empty">
          <EmptyState
            icon={ArrowLeftRight}
            space="active"
            title="No transactions yet"
            description="Add what you spend or earn, one item at a time."
            // When the bank file flow ships (HEM-034) this becomes: description "Upload a bank file and
            // we will sort the rows for you, or add one by hand.", primaryAction "Upload a file" (to
            // /transactions/import) and "Add one by hand" below it.
            primaryAction={{ label: "Add spending", onClick: () => openForm(null, "spending", true) }}
          />
          <div className="mt-2 flex justify-center">
            <Button type="button" variant="ghost" onClick={() => openForm(null, "earnings", true)}>
              Add earnings
            </Button>
          </div>
        </div>
      ) : empty ? (
        <div data-testid="no-match" className="pt-6">
          <p className="text-body">Nothing matches these filters.</p>
          {isFiltered(filters) ? (
            <Button
              type="button"
              variant="ghost"
              className="mt-2 -ml-4"
              onClick={() => {
                applyFilters(clearedFilters());
                syncUrl({ type: "all", contract: "" });
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : (
        <div>
          <TransactionList items={items} today={today} household={household} reference={ref} onOpen={edit} />
          {list.next ? (
            <div className="mt-6">
              <Button type="button" variant="ghost" className="w-full" disabled={moreBusy} aria-busy={moreBusy || undefined} onClick={loadMore} data-testid="load-more">
                {moreBusy ? "Loading…" : `Show ${PAGE_SIZE} more`}
              </Button>
            </div>
          ) : null}
          {moreError ? (
            <div className="mt-3">
              <FormMessage kind="error">We could not load more transactions just now.</FormMessage>
            </div>
          ) : null}
        </div>
      )}

      <ExpenseFormDialog
          key={`spending-${spending.key}`}
          open={spending.open}
          onOpenChange={(open) => (open ? setSpending((s) => ({ ...s, open: true })) : closeForm("spending"))}
          spaceId={spaceId}
          expense={spending.record ? toExpenseDraft(spending.record) : null}
          imported={spending.record?.source === "import"}
          reference={ref}
          finalFocus={finalFocus}
          onSaved={(_saved, again) => {
            const edited = spending.record !== null;
            // The opener may be gone after the reload, so focus goes to the list heading.
            if (!again) {
              focusAfterClose.current = true;
              closeForm("spending");
            }
            toast(edited ? "Spending saved." : again ? "Spending added. Add another." : "Spending added.");
            refresh();
          }}
          onDeleted={() => {
            focusAfterClose.current = true;
            closeForm("spending");
            toast("Transaction deleted.");
            refresh();
          }}
        />
      <EntryFormDialog
          key={`earnings-${earnings.key}`}
          open={earnings.open}
          onOpenChange={(open) => (open ? setEarnings((s) => ({ ...s, open: true })) : closeForm("earnings"))}
          spaceId={spaceId}
          entry={earnings.record ? toEntryDraft(earnings.record) : null}
          imported={earnings.record?.source === "import"}
          reference={ref}
          finalFocus={finalFocus}
          onSaved={() => {
            const edited = earnings.record !== null;
            focusAfterClose.current = true;
            closeForm("earnings");
            toast(edited ? "Earnings saved." : "Earnings added.");
            refresh();
          }}
          onDeleted={() => {
            focusAfterClose.current = true;
            closeForm("earnings");
            toast("Transaction deleted.");
            refresh();
          }}
        />
    </>
  );
}

/**
 * Keeps the address in step with the switch (`?type=spending`), so a reload or a shared link shows the
 * same list. `history.replaceState` does not ask the server for the page again.
 */
function syncUrl({ type, contract }: { type: TypeFilter; contract: string }) {
  const params = new URLSearchParams();
  if (type !== "all") params.set("type", type);
  if (contract) params.set("contract", contract);
  const query = params.toString();
  window.history.replaceState(window.history.state, "", query ? `/transactions?${query}` : "/transactions");
}

/** An active filter: its label plus a remove button with its own 44 px hit area (minimal-ui.md 10.2). */
function Chip({ label, onRemove, testId }: { label: string; onRemove: () => void; testId?: string }) {
  return (
    <li className="inline-flex min-h-11 items-center rounded-lg border border-border bg-card pl-3" data-testid={testId}>
      <span className="text-body">{label}</span>
      <Button type="button" variant="ghost" size="icon" aria-label={`Remove filter: ${label}`} onClick={onRemove}>
        <X aria-hidden="true" />
      </Button>
    </li>
  );
}
