"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { NAV } from "./nav";

function typing(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

/** Global keys: Cmd/Ctrl+K palette, "G then letter" to jump, "?" for the list. */
export function useGlobalShortcuts(companyId: string, open: { palette: () => void; help: () => void }) {
  const router = useRouter();
  const pendingG = useRef<number>(0);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open.palette();
        return;
      }
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "?") {
        event.preventDefault();
        open.help();
        return;
      }
      if (event.key.toLowerCase() === "g") {
        pendingG.current = Date.now();
        return;
      }
      if (Date.now() - pendingG.current < 1200) {
        const item = NAV.find((n) => n.shortcut.endsWith(event.key.toUpperCase()));
        pendingG.current = 0;
        if (item) {
          event.preventDefault();
          router.push(item.href(companyId));
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [companyId, open, router]);
}

export const SHORTCUTS: Array<[string, string]> = [
  ["⌘ K / Ctrl K", "Command palette: go anywhere, start work, set a goal"],
  ...NAV.map((n) => [n.shortcut, `Go to ${n.label}`] as [string, string]),
  ["A / D", "Approve / deny the focused inbox item"],
  ["J / K", "Next / previous item in the inbox"],
  ["?", "This list"]
];
