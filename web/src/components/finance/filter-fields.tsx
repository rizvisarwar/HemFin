"use client";

import { memberLabel } from "@/components/finance/finance-parts";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import type { MemberResponse } from "@/lib/api";

/** The "Applies to" filter (household only): All, Whole household or one member (finance.md 4.1). Not `AppliesToSelect`, whose "" means the household. */
export function AppliesFilter({
  prefix,
  value,
  onChange,
  members,
}: {
  prefix: string;
  value: string;
  onChange: (next: string) => void;
  members: Pick<MemberResponse, "user_id" | "display_name">[];
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={`${prefix}-applies`} className="text-body">
        Applies to
      </Label>
      <NativeSelect id={`${prefix}-applies`} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="all">All</option>
        <option value="household">Whole household</option>
        {members.map((m) => (
          <option key={m.user_id} value={m.user_id}>
            {memberLabel(m)}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
