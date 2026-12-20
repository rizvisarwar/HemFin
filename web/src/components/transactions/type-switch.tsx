"use client";

import { useRouter } from "next/navigation";
import { Segmented } from "@/components/ui/segmented";

/**
 * TEMPORARY (HEM-035): picks between the Expenses and Income lists on /transactions. HEM-036 replaces
 * it with the merged list and its All, Spending and Earnings switch (minimal-ui.md 10.2).
 */
export function TypeSwitch({ value }: { value: "spending" | "earnings" }) {
  const router = useRouter();
  return (
    <div className="mb-6">
      <Segmented
        label="Transaction type"
        options={[
          { value: "spending", label: "Spending" },
          { value: "earnings", label: "Earnings" },
        ]}
        value={value}
        onValueChange={(next) => router.push(`/transactions?type=${next}`)}
      />
    </div>
  );
}
