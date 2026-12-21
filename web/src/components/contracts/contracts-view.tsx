"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, FileText } from "lucide-react";
import { useFormat } from "@/components/format-provider";
import { AppPageHeader } from "@/components/layout/app-page-header";
import { useActiveSpace } from "@/components/layout/app-shell-client";
import { Button } from "@/components/ui/button";
import { CategorySelect } from "@/components/ui/category-select";
import { Disclosure } from "@/components/ui/disclosure";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/form-message";
import { Row, RowList } from "@/components/ui/row-list";
import { useToast } from "@/components/ui/toast";
import type { ContractResponse } from "@/lib/api";
import { categoryLabel, forMemberText, ListSkeleton, useReferenceData, useToday } from "@/components/finance/finance-parts";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useListHeading } from "@/lib/hooks/use-list-heading";
import { usePagedList } from "@/lib/hooks/use-paged-list";
import { getRecurringCost, listContracts } from "@/lib/contracts/client";
import { ACTIVE, categoryFilterLabel, ENDED, endedLabel } from "@/lib/contracts/contracts";
import { categoryGroups } from "@/lib/finance/common";
import { ContractFormDialog } from "./contract-form-dialog";
import { ContractAmount, SoonChips, urgentChip } from "./contract-parts";

/**
 * The contracts of the active space (minimal-ui.md 10.3): one row list of the active contracts, the ended ones
 * behind an "Ended (n)" disclosure, and the recurring cost as a subline under the title. There are no filters.
 * Keyed by the space id, so switching space reads the new space's data.
 */
export function ContractsView() {
  const space = useActiveSpace();
  return <SpaceContracts key={space.id} spaceId={space.id} household={space.type === "household"} />;
}

type Cost = { amount: string; currency: string } | null;

function SpaceContracts({ spaceId, household }: { spaceId: string; household: boolean }) {
  const router = useRouter();
  const search = useSearchParams();
  const toast = useToast();
  const hydrated = useHydrated();
  const { calendarDate, money } = useFormat();
  const today = useToday();
  const ref = useReferenceData(spaceId, household);

  const active = usePagedList(spaceId, ACTIVE, listContracts);
  const ended = usePagedList(spaceId, ENDED, listContracts);
  const [cost, setCost] = React.useState<Cost>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [formOpen, setFormOpen] = React.useState(search.get("new") === "1");
  const [formKey, setFormKey] = React.useState(0);
  const { ref: heading, focus: focusHeading } = useListHeading();

  // The recurring cost is the API's figure (Overview's summary). If it cannot be read, the subline is left out.
  const [costTick, setCostTick] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    getRecurringCost(spaceId).then((res) => {
      if (live) setCost(res.ok ? res.data.recurring_monthly : null);
    });
    return () => {
      live = false;
    };
  }, [spaceId, costTick]);

  // After a delete the detail page sends the user here: focus the list heading (the row they came from is gone).
  const afterDelete = search.get("deleted") === "1";
  React.useEffect(() => {
    if (!afterDelete || active.list.status === "loading") return;
    focusHeading();
    router.replace("/contracts");
  }, [afterDelete, active.list.status, router, focusHeading]);

  // The success message goes after 5 seconds.
  React.useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 5000);
    return () => clearTimeout(t);
  }, [message]);

  function openForm() {
    setFormKey((n) => n + 1);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    if (search.get("new") === "1") router.replace("/contracts");
  }

  const items = active.list.status === "ready" ? active.list.items : [];
  const endedItems = ended.list.status === "ready" ? ended.list.items : [];
  // An empty page is a space with no contract at all. If the ended list could not be read it counts as none.
  const settled = active.list.status !== "loading" && ended.list.status !== "loading";
  // Category applies to both lists. A space with no contract at all is the empty page; a filter that matches nothing is not.
  const category = active.filters.category;
  const filtered = category !== "";
  const emptyPage = active.list.status === "ready" && items.length === 0 && settled && endedItems.length === 0 && !filtered;
  const groups = React.useMemo(() => categoryGroups(ref.categories, "key"), [ref.categories]);
  function setCategory(next: string) {
    active.applyFilters({ ...active.filters, category: next });
    ended.applyFilters({ ...ended.filters, category: next });
  }
  const forMember = (c: ContractResponse) => forMemberText(ref, household, c.member_user_id);

  const subline = cost && !/^0*(\.0*)?$/.test(cost.amount) ? `Recurring cost: ${money(cost.amount, { currency: cost.currency })} a month` : undefined;
  const addButton = (
    <Button type="button" disabled={!hydrated} onClick={openForm} data-testid="add-contract">
      Add a contract
    </Button>
  );

  function rows(list: ContractResponse[], isEnded: boolean) {
    return list.map((c) => {
      // The meta line is the kind of contract (not repeated when it is the name), who it is for and the provider.
      const kind = categoryLabel(ref, c.category);
      const meta = [kind && kind.toLowerCase() !== c.name.toLowerCase() ? kind : "", forMember(c), c.provider].filter(Boolean).join(" · ");
      // The dates sit on their own line, which wraps and never truncates; one badge (the most urgent) beside them.
      const s = c.schedule;
      const dates = isEnded
        ? "Ended"
        : [s.renewal_date ? `Renews ${calendarDate(s.renewal_date)}` : "No renewal date", s.notice_deadline ? `Notice by ${calendarDate(s.notice_deadline)}` : ""].filter(Boolean).join(" · ");
      const urgent = isEnded ? null : urgentChip(c, today);
      return (
        <Row
          key={c.id}
          testId="contract-row"
          href={`/contracts/${c.id}`}
          title={c.name}
          meta={meta || undefined}
          trailing={<ContractAmount contract={c} />}
          extra={
            <>
              <span className="text-small text-muted-foreground" data-testid="contract-dates">
                {dates}
              </span>
              <SoonChips chips={[urgent]} />
            </>
          }
        />
      );
    });
  }

  return (
    <>
      <AppPageHeader title="Contracts" description={subline} primaryAction={emptyPage ? undefined : addButton} />
      <h2 ref={heading} tabIndex={-1} className="sr-only outline-none">
        Your contracts
      </h2>

      <FormMessage kind="success">{message}</FormMessage>
      <p className="sr-only" role="status" aria-live="polite" data-testid="result-count">
        {active.list.status === "ready"
          ? `${items.length} ${items.length === 1 ? "contract" : "contracts"} shown${active.list.next ? ", more available" : ""}`
          : active.list.status === "loading"
            ? "Loading contracts"
            : ""}
      </p>

      {emptyPage ? null : (
        <div className="mb-4">
          <Button
            type="button"
            variant="ghost"
            className="-ml-4"
            aria-expanded={filterOpen}
            aria-controls="contract-filters"
            onClick={() => setFilterOpen((o) => !o)}
            data-testid="filter-toggle"
          >
            {categoryFilterLabel(category)}
            <ChevronDown aria-hidden="true" className={filterOpen ? "rotate-180 transition-transform" : "transition-transform"} />
          </Button>
          <div id="contract-filters" hidden={!filterOpen} data-testid="filters">
            <CategorySelect id="filter-category" name="category" label="Category" groups={groups} value={category} onValueChange={setCategory} emptyLabel="All categories" />
          </div>
        </div>
      )}

      {active.list.status === "error" ? (
        <div data-testid="contracts-error">
          <FormMessage kind="error">We could not load your contracts just now.</FormMessage>
          <Button type="button" variant="outline" className="mt-3" onClick={active.refresh}>
            Retry
          </Button>
        </div>
      ) : active.list.status === "loading" || !settled ? (
        <ListSkeleton label="Loading contracts" testId="contracts-loading" />
      ) : emptyPage ? (
        <EmptyState
          icon={FileText}
          space="active"
          title="No contracts yet"
          description="Add insurance, subscriptions and bills in one place. We will remind you before each one renews."
          primaryAction={{ label: "Add a contract", onClick: openForm }}
        />
      ) : (
        <div data-testid="contracts-list">
          {items.length > 0 ? (
            <RowList label="Contracts">{rows(items, false)}</RowList>
          ) : filtered && endedItems.length === 0 ? (
            <div data-testid="no-match">
              <p className="text-body">Nothing matches this filter.</p>
              <Button type="button" variant="ghost" className="mt-2 -ml-4" onClick={() => setCategory("")}>
                Clear filter
              </Button>
            </div>
          ) : (
            <p className="text-body text-muted-foreground" data-testid="no-active">
              No active contracts.
            </p>
          )}
          {active.list.status === "ready" && active.list.next ? (
            <div className="mt-4">
              <Button type="button" variant="ghost" className="w-full" disabled={active.moreBusy} aria-busy={active.moreBusy || undefined} onClick={active.loadMore} data-testid="load-more">
                {active.moreBusy ? "Loading…" : "Show more contracts"}
              </Button>
            </div>
          ) : null}
          {active.moreError ? (
            <div className="mt-3">
              <FormMessage kind="error">We could not load more contracts just now.</FormMessage>
            </div>
          ) : null}

          {endedItems.length > 0 ? (
            <Disclosure
              id="ended-contracts"
              testId="ended"
              className="mt-6"
              label={endedLabel(endedItems.length, ended.list.status === "ready" && ended.list.next !== null)}
            >
              <RowList label="Ended contracts">{rows(endedItems, true)}</RowList>
              {ended.list.status === "ready" && ended.list.next ? (
                <Button type="button" variant="ghost" className="mt-2 w-full" disabled={ended.moreBusy} onClick={ended.loadMore}>
                  {ended.moreBusy ? "Loading…" : "Show more ended contracts"}
                </Button>
              ) : null}
            </Disclosure>
          ) : null}
        </div>
      )}

      <ContractFormDialog
        key={formKey}
        open={formOpen}
        onOpenChange={(open) => (open ? setFormOpen(true) : closeForm())}
        spaceId={spaceId}
        contract={null}
        referenceStatus={ref.status}
        onRetryReference={ref.retry}
        categories={ref.categories}
        members={ref.members}
        onSaved={() => {
          closeForm();
          setMessage("Contract saved.");
          toast("Contract saved");
          active.refresh();
          setCostTick((n) => n + 1);
        }}
      />
    </>
  );
}
