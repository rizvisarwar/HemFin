"use client";

import * as React from "react";
import { DueChip } from "@/components/ui/due-chip";
import { FREQUENCY_PHRASE } from "@/components/ui/frequency-select";
import { MoneyText } from "@/components/ui/money-text";
import { cn } from "@/lib/utils";
import type { ContractResponse } from "@/lib/api";
import { noticeChip, paymentChip, renewalChip, type Chip } from "@/lib/contracts/contracts";
import { daysBetween } from "@/lib/finance/common";

/** "4 350,00 kr" and the frequency in words. */
export function ContractAmount({ contract, align = "right" }: { contract: ContractResponse; align?: "left" | "right" }) {
  return (
    <span className={cn("inline-flex shrink-0 flex-col whitespace-nowrap", align === "right" ? "items-end text-right" : "items-start")}>
      <MoneyText amount={contract.amount} currency={contract.currency} size="md" />
      <span className="text-small text-muted-foreground">{FREQUENCY_PHRASE[contract.frequency]}</span>
    </span>
  );
}

/** The warning chips for what is close: a payment or renewal within 7 days, a notice deadline within 30. */
export function soonChips(contract: ContractResponse, today: string): Chip[] {
  const s = contract.schedule;
  return [paymentChip(s.next_payment_date, today), renewalChip(s.renewal_date, today), noticeChip(s.notice_deadline, today)].filter(
    (c): c is Chip => c !== null,
  );
}

/**
 * The one most urgent warning for a row (the soonest of the payment, renewal and notice dates that are close
 * enough to warn). A row shows one badge; the other dates are plain text (minimal-ui.md 9.9, 10.3).
 */
export function urgentChip(contract: ContractResponse, today: string): Chip | null {
  const s = contract.schedule;
  const dates: Record<Chip["key"], string | null> = { payment: s.next_payment_date, renewal: s.renewal_date, notice: s.notice_deadline };
  let best: { chip: Chip; days: number } | null = null;
  for (const chip of soonChips(contract, today)) {
    const date = dates[chip.key];
    if (!date) continue;
    const days = daysBetween(today, date);
    if (best === null || days < best.days) best = { chip, days };
  }
  return best?.chip ?? null;
}

export function SoonChips({ chips: all, className }: { chips: (Chip | null)[]; className?: string }) {
  const chips = all.filter((c): c is Chip => c !== null);
  if (chips.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {chips.map((c) => (
        <DueChip key={c.key} tone="soon">
          {c.text}
        </DueChip>
      ))}
    </div>
  );
}
