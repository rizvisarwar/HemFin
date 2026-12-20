import * as React from "react";
import { cn } from "@/lib/utils";

/** Multi-line text, styled like `Input` (16 px text, `--input` border, invalid and focus rings). Presentational only. */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "min-h-22 w-full min-w-0 resize-y rounded-lg border border-input bg-card px-3 py-2 text-base transition-colors hover:border-foreground/60 placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
