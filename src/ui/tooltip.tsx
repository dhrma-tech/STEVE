"use client";

import * as RadixTooltip from "@radix-ui/react-tooltip";
import { Kbd } from "./kbd";

export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return (
    <RadixTooltip.Provider delayDuration={350} skipDelayDuration={150}>
      {children}
    </RadixTooltip.Provider>
  );
}

export function Tooltip({ content, shortcut, children, side = "top" }: { content: React.ReactNode; shortcut?: string; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          sideOffset={6}
          className="enter z-50 flex items-center gap-2 rounded-control bg-ink px-2 py-1 text-micro text-paper shadow-float"
        >
          {content}
          {shortcut ? <Kbd className="border-paper/30 bg-transparent text-paper/80">{shortcut}</Kbd> : null}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}
