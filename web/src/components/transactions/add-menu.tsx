"use client";

import * as React from "react";
import { Banknote, FileText, Plus, Receipt, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export type AddChoice = "spending" | "earnings" | "contract";

const CHOICES: { value: AddChoice; label: string; icon: LucideIcon }[] = [
  { value: "spending", label: "Spending", icon: Receipt },
  { value: "earnings", label: "Earnings", icon: Banknote },
  { value: "contract", label: "Contract", icon: FileText },
];

/**
 * The one "Add" control of the screen (minimal-ui.md M5, 10.2): a bottom sheet with three rows on a
 * phone, a small menu from md up. Both are the same three choices; CSS shows one of them, so there
 * is a single visible "Add" button at every width.
 */
export function AddMenu({ disabled, onChoose }: { disabled?: boolean; onChoose: (choice: AddChoice) => void }) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <div className="md:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger render={<Button type="button" className="w-full" disabled={disabled} data-testid="add-transaction" />}>
            <Plus aria-hidden="true" />
            Add
          </SheetTrigger>
          <SheetContent side="bottom" className="pb-[env(safe-area-inset-bottom)]" data-testid="add-sheet">
            <SheetHeader>
              <SheetTitle className="text-section-title">Add</SheetTitle>
            </SheetHeader>
            <ul className="px-2 pb-3">
              {CHOICES.map(({ value, label, icon: Icon }) => (
                <li key={value}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onChoose(value);
                    }}
                    className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-body text-foreground hover:bg-accent focus-visible:bg-accent"
                  >
                    <Icon aria-hidden="true" className="size-5" />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </SheetContent>
        </Sheet>
      </div>
      <div className="hidden md:block">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" disabled={disabled} data-testid="add-transaction-menu" />}>
            <Plus aria-hidden="true" />
            Add
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {CHOICES.map(({ value, label, icon: Icon }) => (
              <DropdownMenuItem key={value} className="min-h-11 px-3 text-base" onClick={() => onChoose(value)}>
                <Icon aria-hidden="true" />
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
}
