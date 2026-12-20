"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarClock, CreditCard, RefreshCw, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ImportFlow, type FlowPhase } from "@/components/analysis/import-flow";
import { useFormat } from "@/components/format-provider";
import { AppPageHeader } from "@/components/layout/app-page-header";
import { useActiveSpace } from "@/components/layout/app-shell-client";
import { Button } from "@/components/ui/button";
import { DueChip } from "@/components/ui/due-chip";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/form-message";
import { HemCard } from "@/components/ui/hem-card";
import { MoneyText } from "@/components/ui/money-text";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import type { DashboardEventResponse, DashboardResponse } from "@/lib/api";
import {
  daysUntil,
  dueChip,
  EVENT_LABEL,
  isFirstRun,
  isZeroAmount,
  monthLabel,
} from "@/lib/dashboard/dashboard";

const EVENT_ICON: Record<DashboardEventResponse["type"], LucideIcon> = {
  payment: CreditCard,
  renewal: RefreshCw,
  notice_deadline: CalendarClock,
};

function Event({ event, today }: { event: DashboardEventResponse; today: string }) {
  const { calendarDate } = useFormat();
  const Icon = EVENT_ICON[event.type];
  const chip = dueChip(event.type, daysUntil(event.date, today));
  // A stacked card at every width (the main column is 672 px, too narrow for a row of fixed columns).
  return (
    <li
      data-testid="upcoming-event"
      className="min-w-0 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-body-strong">
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {EVENT_LABEL[event.type]}
        </span>
        <span className="shrink-0 whitespace-nowrap text-small text-muted-foreground">
          {calendarDate(event.date)}
        </span>
      </div>
      <Link
        href={`/contracts/${event.contract_id}`}
        className="mt-1 flex min-h-11 min-w-0 items-center text-body text-primary underline-offset-4 hover:underline"
      >
        <span className="line-clamp-2 break-words">{event.contract_name}</span>
      </Link>
      {event.amount ? (
        <div className="whitespace-nowrap">
          <MoneyText amount={event.amount.amount} currency={event.amount.currency} />
        </div>
      ) : null}
      {chip ? (
        <div className="mt-2">
          <DueChip tone={chip.tone}>{chip.text}</DueChip>
        </div>
      ) : null}
    </li>
  );
}

function Upcoming({ data, today }: { data: DashboardResponse; today: string }) {
  return (
    <section aria-labelledby="upcoming-heading" className="min-w-0 md:col-span-1" data-testid="upcoming">
      <h2 id="upcoming-heading" className="mb-3 text-h2">
        Next 30 days
      </h2>
      {data.upcoming.length === 0 ? (
        <HemCard>
          <EmptyState
            variant="inline"
            icon={CalendarClock}
            title="Nothing due in 30 days"
            description="Payments, renewals and notice deadlines show here as they come up."
            secondaryAction={{ label: "Add a contract", href: "/contracts" }}
            space="active"
            titleAs="h3"
          />
        </HemCard>
      ) : (
        <ul className="space-y-3">
          {data.upcoming.map((e) => (
            <Event key={`${e.type}-${e.contract_id}-${e.date}`} event={e} today={today} />
          ))}
        </ul>
      )}
      <Link
        href="/contracts"
        className="mt-3 inline-flex min-h-11 items-center text-small font-medium text-primary underline-offset-4 hover:underline"
      >
        Contracts and expenses in one place. See all
      </Link>
    </section>
  );
}

function HouseholdPrivacy() {
  const space = useActiveSpace();
  if (space.type !== "household") return null;
  return (
    <p className="mt-4 text-center text-small text-muted-foreground" data-testid="first-run-privacy">
      Household members see only what the household shares.
    </p>
  );
}

/**
 * Overview. In the Personal space with no expenses and no earnings yet, the centred upload prompt
 * (minimal-ui.md 11.3) comes first: it replaces the first-run empty state, and contracts do not hide it.
 * The flow keeps the page while a report or the saved note is on screen, even after the page's data
 * reloads and the space is no longer empty.
 */
export function DashboardView({ data, today, noTransactions = false }: { data: DashboardResponse; today: string; noTransactions?: boolean }) {
  const space = useActiveSpace();
  return <DashboardBody key={space.id} data={data} today={today} noTransactions={noTransactions && space.type === "personal"} />;
}

function DashboardBody({ data, today, noTransactions }: { data: DashboardResponse; today: string; noTransactions: boolean }) {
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
    // The action header only while the prompt is showing: with a report or the saved note there is one primary at a time.
    // While the report is up, the title and the report share one 960 px block from xl (one left edge).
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
    return (
      <>
        <AppPageHeader title="Overview" />
        <div data-testid="dashboard-first-run">
          <EmptyState
            icon={Wallet}
            title="Start with your bills"
            description="Add a contract or record an expense. Totals and upcoming payments appear here once you have a few records."
            primaryAction={{ label: "Add a contract", href: "/contracts" }}
            secondaryAction={{ label: "Record an expense instead", href: "/transactions?type=spending" }}
            space="active"
          />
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
  // One Add button only (spec 10.1, M5). The Import entry lives on Transactions and in the empty-state prompt.
  return (
    <AppPageHeader
      title="Overview"
      primaryAction={
        <Button nativeButton={false} render={<Link href="/transactions?type=spending" />}>
          Add an expense
        </Button>
      }
    />
  );
}

function Figures({ data, today }: { data: DashboardResponse; today: string }) {
  const month = monthLabel(data.month);
  const { spent_this_month: spent, recurring_monthly: recurring, income_this_month: income } = data;
  return (
    <>
      <div data-testid="dashboard">
        <div className="grid gap-4 md:grid-cols-2 md:gap-6">
          <StatCard
            title="Spent this month"
            value={<MoneyText amount={spent.amount} currency={spent.currency} size="lg" />}
            hint={isZeroAmount(spent.amount) ? "No expenses this month yet. Record one to see it here." : month}
          />
          <StatCard
            title="Recurring cost"
            value={
              <span className="flex flex-wrap items-baseline gap-x-2">
                <MoneyText amount={recurring.amount} currency={recurring.currency} size="lg" />
                <span className="text-small text-muted-foreground">a month</span>
              </span>
            }
            hint="Contracts, as a monthly amount"
          />
          <StatCard
            title="Earnings this month"
            value={<MoneyText amount={income.amount} currency={income.currency} size="lg" signDisplay="exceptZero" />}
            hint={
              isZeroAmount(income.amount)
                ? "No earnings this month yet. Record some to see it here."
                : `Received in ${month}`
            }
            className="md:col-span-1 md:self-start"
          />
          <Upcoming data={data} today={today} />
        </div>
      </div>
    </>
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
      <div className="grid gap-4 md:grid-cols-2 md:gap-6">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <div className="space-y-3 md:col-span-1">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    </div>
  );
}
