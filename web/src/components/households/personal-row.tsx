"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { setActiveSpace } from "@/app/actions";
import { Row } from "@/components/ui/row-list";

/**
 * The "Personal" row of the household list (minimal-ui.md 10.4): a tap makes Personal the active space and
 * opens its Overview. Personal is not a household, so it has no members and no page of its own.
 */
export function PersonalRow({ personalId }: { personalId: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  return (
    <Row
      testId="personal-row"
      title="Personal"
      meta="Only you can see it"
      label="Personal, only you can see it"
      onClick={async () => {
        if (busy) return;
        setBusy(true);
        await setActiveSpace(personalId).catch(() => false);
        router.push("/dashboard");
        router.refresh();
        setBusy(false);
      }}
    />
  );
}
