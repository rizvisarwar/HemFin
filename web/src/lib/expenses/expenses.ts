/**
 * Display and form rules for expenses (docs/design/finance.md section 5). Amounts stay strings; the
 * browser never adds money up (F10).
 */
import { parseAmount } from "../finance/amount.ts";
import type { components } from "@hemfin/api-client";
import { futureDateError } from "../finance/common.ts";

/**
 * What the expense form needs of a record it edits. The merged Transactions list carries these
 * fields (an `ExpenseOut` has them too), so the form opens without another request.
 */
export type ExpenseDraft = Pick<
  components["schemas"]["ExpenseOut"],
  "id" | "amount" | "currency" | "category_id" | "spent_on" | "description" | "merchant" | "contract_id" | "member_user_id"
>;

// ---- Form --------------------------------------------------------------------------------------

export interface ExpenseFormValues {
  /** The amount as typed, parsed on submit. */
  amount: string;
  category_id: string;
  spent_on: string;
  description: string;
  merchant: string;
  /** "" for no contract. */
  contract_id: string;
  /** "" is the whole household. */
  member_user_id: string;
}

export type ExpenseFormField = keyof ExpenseFormValues;
export type ExpenseFormErrors = Partial<Record<ExpenseFormField, string>>;

/** Body for create (POST) and edit (PATCH): every editable field, nullable ones null when empty. */
export interface ExpensePayload {
  category_id: string;
  amount: string;
  spent_on: string;
  description: string | null;
  merchant: string | null;
  contract_id: string | null;
  member_user_id: string | null;
}

export const MERCHANT_MAX = 80;

export interface ExpenseValidateOptions {
  /** Today as a calendar date, for the one-day-ahead rule. */
  today: string;
}

/** Checks the form the way finance.md 5.2 says. Returns the errors, and the API body when there are none. */
export function validateExpense(
  v: ExpenseFormValues,
  opts: ExpenseValidateOptions,
): { errors: ExpenseFormErrors; payload?: ExpensePayload } {
  const errors: ExpenseFormErrors = {};
  const amount = parseAmount(v.amount);
  if (!amount.ok) errors.amount = amount.message;
  if (v.category_id === "") errors.category_id = "Choose a category.";
  if (v.spent_on === "") errors.spent_on = "Enter the date you paid.";
  else {
    const late = futureDateError(v.spent_on, opts.today);
    if (late) errors.spent_on = late;
  }
  if (Object.keys(errors).length > 0 || !amount.ok) return { errors };
  return {
    errors,
    payload: {
      category_id: v.category_id,
      amount: amount.value,
      spent_on: v.spent_on,
      description: v.description.trim() || null,
      merchant: v.merchant.trim() || null,
      contract_id: v.contract_id || null,
      member_user_id: v.member_user_id || null,
    },
  };
}

// ---- Last used category (F19) ------------------------------------------------------------------

const LAST_CATEGORY_KEY = (spaceId: string) => `hemfin:last-category:${spaceId}`;

/** The category last used in this space in this browser, or "". A per-viewer convenience: storage may be blocked. */
export function readLastCategory(spaceId: string): string {
  try {
    return window.localStorage.getItem(LAST_CATEGORY_KEY(spaceId)) ?? "";
  } catch {
    return "";
  }
}

export function writeLastCategory(spaceId: string, categoryId: string): void {
  try {
    window.localStorage.setItem(LAST_CATEGORY_KEY(spaceId), categoryId);
  } catch {
    // Blocked storage: the form simply starts empty next time.
  }
}
