"use client";

import * as RadixMenu from "@radix-ui/react-dropdown-menu";
import { cn } from "./cn";

export const MenuRoot = RadixMenu.Root;
export const MenuTrigger = RadixMenu.Trigger;

export function MenuContent({ children, align = "end" }: { children: React.ReactNode; align?: "start" | "end" }) {
  return (
    <RadixMenu.Portal>
      <RadixMenu.Content align={align} sideOffset={6} className="enter z-50 min-w-48 rounded-panel border border-line bg-surface p-1 shadow-float">
        {children}
      </RadixMenu.Content>
    </RadixMenu.Portal>
  );
}

export function MenuItem({ children, onSelect, danger, className }: { children: React.ReactNode; onSelect?: () => void; danger?: boolean; className?: string }) {
  return (
    <RadixMenu.Item
      onSelect={onSelect}
      className={cn(
        "flex h-8 cursor-pointer select-none items-center gap-2 rounded-[4px] px-2 text-small text-ink outline-none data-[highlighted]:bg-surface-2",
        danger && "text-fail",
        className
      )}
    >
      {children}
    </RadixMenu.Item>
  );
}

export function MenuSeparator() {
  return <RadixMenu.Separator className="my-1 h-px bg-line" />;
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <RadixMenu.Label className="px-2 py-1.5 text-micro uppercase tracking-[0.06em] text-ink-3">{children}</RadixMenu.Label>;
}
