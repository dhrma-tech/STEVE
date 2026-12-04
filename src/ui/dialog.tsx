"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "./cn";

export const DialogRoot = RadixDialog.Root;
export const DialogTrigger = RadixDialog.Trigger;
export const DialogClose = RadixDialog.Close;

export function DialogContent({
  title,
  description,
  children,
  className,
  hideTitle = false
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  hideTitle?: boolean;
}) {
  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="fixed inset-0 z-40 bg-ink/25 backdrop-blur-[1px] data-[state=open]:animate-[enter-up_150ms_var(--ease-out)]" />
      <RadixDialog.Content
        className={cn(
          "enter fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-32px)] max-w-lg -translate-x-1/2 rounded-panel border border-line bg-surface p-5 shadow-float focus:outline-none",
          className
        )}
      >
        <div className={cn("mb-4 flex items-start justify-between gap-4", hideTitle && "sr-only")}>
          <div>
            <RadixDialog.Title className="font-display text-display-m text-ink">{title}</RadixDialog.Title>
            {description ? <RadixDialog.Description className="mt-1 text-small text-ink-2">{description}</RadixDialog.Description> : null}
          </div>
          <RadixDialog.Close aria-label="Close" className="rounded-control p-1 text-ink-3 hover:bg-surface-2 hover:text-ink">
            <X size={16} />
          </RadixDialog.Close>
        </div>
        {hideTitle && description ? <RadixDialog.Description className="sr-only">{description}</RadixDialog.Description> : null}
        {children}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
