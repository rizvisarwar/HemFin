"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Wallet } from "lucide-react";
import { ImportFlow, type FlowPhase } from "@/components/analysis/import-flow";
import { useFormat } from "@/components/format-provider";
import { AppPageHeader } from "@/components/layout/app-page-header";
import { useActiveSpace } from "@/components/layout/app-shell-client";
import { AddMenu, type AddChoice } from "@/components/transactions/add-menu";
import { DueChip } from "@/components/ui/due-chip";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/form-message";
import { MoneyText } from "@/components/ui/money-text";
import { Row, RowList } from "@/components/ui/row-list";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardEventResponse, DashboardResponse } from "@/lib/api";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { daysUntil, dueChip, EVENT_LABEL, isFirstRun, monthLabel } from "@/lib/dashboard/dashboard";

/** "Coming up" shows at most this many rows. The rest is on Contracts (minimal-ui.md 10.1). */
const UPCOMING_ROWS = 3;

function Event({ event, today }: { event: DashboardEventResponse; today: string }) {
  const { calendarDate } = useFormat();
  const chip = dueChip(event.type, daysUntil(event.date, today));
  return (
    <Row
      testId="upcoming-event"
      href={`/contracts/${event.contract_id}`}
      title={event.contract_name}
      meta={`${EVENT_LABEL[event.type]} · ${calendarDate(event.date)}`}
      trailing={event.amount ? <MoneyText amount={event.amount.amount} currency={event.amount.currency} /> : undefined}
      extra={chip ? <DueChip tone={chip.tone}>{chip.text}</DueChip> : undefined}
    />
  );
}

function Upcoming({ data, today }: { data: DashboardResponse; today: string }) {
  const rows = data.upcoming.slice(0, UPCOMING_ROWS);
  return (
    <section aria-labelledby="upcoming-heading" className="min-w-0" data-testid="upcoming">
      <h2 id="upcoming-heading" className="text-section-title">
        Coming up
      </h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-body text-muted-foreground">Nothing due in the next 30 days.</p>
      ) : (
        <RowList label="Coming up" className="mt-2">
          {rows.map((e) => (
            <Event key={`${e.type}-${e.contract_id}-${e.date}`} event={e} today={today} />
          ))}
        </RowList>
      )}
      {/* Underlined and with a chevron, so it is a link without relying on its colour (WCAG 1.4.1). */}
      <Link
        href="/contracts"
        aria-label="See all contracts"
        data-testid="see-all"
        className="mt-2 inline-flex min-h-11 items-center gap-1 text-small font-medium text-primary underline underline-offset-4"
      >
        See all
        <ChevronRight aria-hidden="true" className="size-4" />
      </Link>
    </section>
  );
}

function HouseholdPrivacy() {
  const space = useActiveSpace();
  if (space.type !== "household") return null;
  return (
    <p className="mt-4 text-small text-muted-foreground" data-testid="first-run-privacy">
      Household members see only what the household shares.
    </p>
  );
}

/**
 * Overview. In the Personal space with no expenses and no earnings yet, the upload prompt
 * (minimal-ui.md 11.3) comes first: it is the empty state, and contracts do not hide it.
 * The flow keeps the page while a report or the saved note is on screen, even after the page's data
 * reloads and the space is no longer empty.
 */
export function DashboardView({ data, today, noTransactions = false }: { data: DashboardResponse; today: string; noTransactions?: boolean }) {
  const space = useActiveSpace();
  return <DashboardBody key={space.id} data={data} today={today} noTransactions={noTransactions && space.type === "personal"} />;
}

function DashboardBody({ data, today, noTransactions }: { data: DashboardResponse; today: string; noTransactions: boolean }) {
  const space = useActiveSpace();
  const [started, setStarted] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const [phase, setPhase] = React.useState<FlowPhase>("upload");
  const onPhaseChange = React.useCallback((next: FlowPhase) => {
    setPhase(next);
    if (next !== "upload") setStarted(true);
  }, []);
  const showFlow = !dismissed && (noTransactions || started);
  const firstRun = isFirstRun(data);

  if (showFlow) {
    // The Add button only while the prompt is showing and there are figures: with a report or the saved note there
    // is one primary at a time. While the report is up, the title and the report share one 960 px block from xl.
    return (
      <>
        <div className={phase === "report" ? "xl:-mx-36" : undefined} data-testid="overview-block">
          {firstRun || phase !== "upload" ? <AppPageHeader title="Overview" /> : <OverviewHeader />}
          <div data-testid="dashboard-import">
            <ImportFlow variant="overview" onPhaseChange={onPhaseChange} onFinished={() => setDismissed(true)} />
          </div>
        </div>
        {phase === "upload" && !firstRun ? (
          <div className="mt-10">
            <Figures data={data} today={today} />
          </div>
        ) : null}
      </>
    );
  }

  if (firstRun) {
    const personal = space.type === "personal";
    return (
      <>
        {personal ? <AppPageHeader title="Overview" /> : <OverviewHeader />}
        <div data-testid="dashboard-first-run">
          {personal ? (
            <EmptyState
              icon={Wallet}
              title="Start with your transactions"
              description="Upload a bank file and we will sort it for you, or add one by hand."
              primaryAction={{ label: "Upload a file", href: "/transactions/import" }}
              secondaryAction={{ label: "Add one by hand", href: "/transactions?type=spending&new=1" }}
              space="active"
            />
          ) : (
            <EmptyState
              icon={Wallet}
              title="Nothing here yet"
              description="Add spending, earnings or a contract with Add. Totals and upcoming payments appear here."
              space="active"
            />
          )}
          <HouseholdPrivacy />
        </div>
      </>
    );
  }

  return (
    <>
      <OverviewHeader />
      <Figures data={data} today={today} />
    </>
  );
}

function OverviewHeader() {
  // One Add button only (spec 10.1, M5): spending, earnings or a contract. The Import entry lives on
  // Transactions and in the empty state, not here.
  const router = useRouter();
  const hydrated = useHydrated();
  function choose(choice: AddChoice) {
    if (choice === "contract") router.push("/contracts?new=1");
    else router.push(`/transactions?type=${choice === "spending" ? "spending" : "earnings"}&new=1`);
  }
  return <AppPageHeader title="Overview" primaryAction={<AddMenu disabled={!hydrated} onChoose={choose} />} />;
}

function Figures({ data, today }: { data: DashboardResponse; today: string }) {
  const { spent_this_month: spent, income_this_month: income } = data;
  return (
    <div data-testid="dashboard" className="space-y-10">
      <section aria-labelledby="month-heading">
        <h2 id="month-heading" className="text-section-title">
          This month
        </h2>
        <p className="text-small text-muted-foreground">{monthLabel(data.month)}</p>
        {/* Side by side while they fit; a long amount wraps the second figure below instead of scrolling the page. */}
        <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-4">
          <div className="min-w-0" data-testid="figure-spent">
            <dt className="text-small text-muted-foreground">Spent</dt>
            <dd>
              <MoneyText amount={spent.amount} currency={spent.currency} size="lg" />
            </dd>
          </div>
          <div className="min-w-0" data-testid="figure-earnings">
            <dt className="text-small text-muted-foreground">Earnings</dt>
            <dd>
              <MoneyText amount={income.amount} currency={income.currency} size="lg" signDisplay="exceptZero" />
            </dd>
          </div>
        </dl>
      </section>
      <Upcoming data={data} today={today} />
    </div>
  );
}

export function DashboardError() {
  return (
    <>
      <AppPageHeader title="Overview" />
      <div data-testid="dashboard-error">
        <FormMessage kind="error">We could not load your summary just now.</FormMessage>
      </div>
    </>
  );
}

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" data-testid="dashboard-loading">
      <p className="sr-only" role="status">
        Loading your summary
      </p>
      <Skeleton className="mb-6 h-8 w-48" />
      <div className="grid grid-cols-2 gap-4">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
      <div className="mt-10 space-y-3">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    </div>
  );
}
