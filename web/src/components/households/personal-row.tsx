"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { setActiveSpace } from "@/app/actions";
import { FormMessage } from "@/components/ui/form-message";
import { Row } from "@/components/ui/row-list";

/**
 * The "Personal" row of the household list (minimal-ui.md 10.4): a tap makes Personal the active space and
 * opens its Overview. Personal is not a household, so it has no members and no page of its own.
 */
export function PersonalRow({ personalId }: { personalId: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  return (
    <Row
      testId="personal-row"
      title="Personal"
      meta="Only you can see it"
      label="Personal, only you can see it"
      footer={error ? <FormMessage kind="error">We could not switch to Personal just now. Try again.</FormMessage> : undefined}
      onClick={async () => {
        if (busy) return;
        setBusy(true);
        setError(false);
        const switched = await setActiveSpace(personalId).catch(() => false);
        if (!switched) {
          // The switch failed: stay here, so the Overview that opens is never the old space's.
          setError(true);
          setBusy(false);
          return;
        }
        router.push("/dashboard");
        router.refresh();
        setBusy(false);
      }}
    />
  );
}
