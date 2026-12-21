/**
 * Display and form rules for contracts (docs/design/finance.md section 4). The schedule itself is
 * computed by the API; nothing here works out a payment or renewal date.
 */
import { parseAmount } from "../finance/amount.ts";
import { daysBetween } from "../finance/common.ts";

/** A payment or renewal this close shows a warning chip, a notice deadline within `NOTICE_SOON_DAYS` (finance.md F6). */
export const PAYMENT_SOON_DAYS = 7;
export const NOTICE_SOON_DAYS = 30;

export type Frequency = "weekly" | "monthly" | "quarterly" | "semiannual" | "annual";

// ---- Due chips ---------------------------------------------------------------------------------

function inDays(n: number): string {
  return n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
}

export interface Chip {
  key: "payment" | "renewal" | "notice";
  text: string;
}

/** "Due in 6 days", "Due tomorrow", "Due today" when the next payment is within 7 days; otherwise null. */
export function paymentChip(nextPayment: string | null, today: string): Chip | null {
  if (!nextPayment) return null;
  const n = daysBetween(today, nextPayment);
  if (n < 0 || n > PAYMENT_SOON_DAYS) return null;
  return { key: "payment", text: n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days` };
}

/** "Renews in 6 days" when the renewal is within 7 days; otherwise null. */
export function renewalChip(renewal: string | null, today: string): Chip | null {
  if (!renewal) return null;
  const n = daysBetween(today, renewal);
  if (n < 0 || n > PAYMENT_SOON_DAYS) return null;
  return { key: "renewal", text: n === 0 ? "Renews today" : n === 1 ? "Renews tomorrow" : `Renews in ${n} days` };
}

/** "Notice deadline soon, in 5 days" when the deadline is 0 to 30 days away; otherwise null (a passed one is plain text). */
export function noticeChip(deadline: string | null, today: string): Chip | null {
  if (!deadline) return null;
  const n = daysBetween(today, deadline);
  if (n < 0 || n > NOTICE_SOON_DAYS) return null;
  return { key: "notice", text: `Notice deadline soon, ${inDays(n)}` };
}

/** True when the notice deadline is before today. */
export function noticePassed(deadline: string | null, today: string): boolean {
  return deadline !== null && daysBetween(today, deadline) < 0;
}

// ---- List filters ------------------------------------------------------------------------------

/**
 * The Contracts page reads two lists: the active contracts, and the ended ones behind the "Ended (n)"
 * disclosure (minimal-ui.md 10.3). The status and applies-to filters are gone; Category stays behind a
 * "Filter" disclosure (M8) and applies to both lists.
 */
export interface ContractFilters {
  status: "active" | "cancelled";
  /** A category key (`insurance.home`), a group key (`insurance`), or "" for all. */
  category: string;
}

export const ACTIVE: ContractFilters = { status: "active", category: "" };
export const ENDED: ContractFilters = { status: "cancelled", category: "" };

/** The API query for a list. */
export function filtersToQuery(f: ContractFilters) {
  return { status: f.status, category: f.category || undefined };
}

/** The label of the Filter button: "Filter", or "Filter: 1 applied". */
export function categoryFilterLabel(category: string): string {
  return category ? "Filter: 1 applied" : "Filter";
}

/** "Ended (3)", or "Ended (25+)" when the first page was full and more are waiting. */
export function endedLabel(count: number, more: boolean): string {
  return `Ended (${count}${more ? "+" : ""})`;
}

// ---- Form --------------------------------------------------------------------------------------

export interface ContractFormValues {
  name: string;
  provider: string;
  category_id: string;
  /** The amount as typed, parsed on submit. */
  amount: string;
  frequency: Frequency;
  start_date: string;
  end_date: string;
  auto_renew: boolean;
  /** Text, so the field can be empty or wrong while typing. */
  renewal_term_months: string;
  notice_period_days: string;
  /** "" is the whole household. */
  member_user_id: string;
  notes: string;
}

export type ContractFormField = keyof ContractFormValues;
export type ContractFormErrors = Partial<Record<ContractFormField, string>>;

/** Body for create (POST) and edit (PATCH): every editable field, nullable ones null when empty. */
export interface ContractPayload {
  category_id: string;
  name: string;
  provider: string | null;
  amount: string;
  frequency: Frequency;
  start_date: string;
  end_date: string | null;
  auto_renew: boolean;
  renewal_term_months: number | null;
  notice_period_days: number | null;
  member_user_id: string | null;
  notes: string | null;
}

export const NAME_MAX = 80;
export const NOTES_MAX = 500;
const WHOLE = /^\d+$/;

/** Checks the form the way finance.md 4.3 says. Returns the errors, and the API body when there are none. */
export function validateContract(v: ContractFormValues): { errors: ContractFormErrors; payload?: ContractPayload } {
  const errors: ContractFormErrors = {};
  if (v.name.trim() === "") errors.name = "Enter a name for the contract.";
  if (v.category_id === "") errors.category_id = "Choose a category.";
  const amount = parseAmount(v.amount);
  if (!amount.ok) errors.amount = amount.message;
  if (v.start_date === "") errors.start_date = "Enter the start date.";
  if (v.end_date !== "" && v.start_date !== "" && v.end_date < v.start_date) {
    errors.end_date = "The end date must be on or after the start date.";
  }
  let term: number | null = null;
  if (v.auto_renew) {
    const t = v.renewal_term_months.trim();
    term = WHOLE.test(t) ? Number(t) : NaN;
    if (!(term >= 1 && term <= 120)) errors.renewal_term_months = "Enter a whole number of months, from 1 to 120.";
  }
  let notice: number | null = null;
  const n = v.notice_period_days.trim();
  if (n !== "") {
    notice = WHOLE.test(n) ? Number(n) : NaN;
    if (!(notice >= 0 && notice <= 3650)) errors.notice_period_days = "Enter a whole number of days, for example 30.";
  }
  if (Object.keys(errors).length > 0 || !amount.ok) return { errors };
  return {
    errors,
    payload: {
      category_id: v.category_id,
      name: v.name.trim(),
      provider: v.provider.trim() || null,
      amount: amount.value,
      frequency: v.frequency,
      start_date: v.start_date,
      end_date: v.end_date || null,
      auto_renew: v.auto_renew,
      renewal_term_months: term,
      notice_period_days: notice,
      member_user_id: v.member_user_id || null,
      notes: v.notes.trim() || null,
    },
  };
}
