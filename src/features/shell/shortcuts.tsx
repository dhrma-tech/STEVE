"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ALL_NAV } from "./nav";

function typing(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

/** Global keys: Cmd/Ctrl+K palette, Cmd/Ctrl+I Cofounder, "G then letter" to jump. Not advertised in the UI. */
export function useGlobalShortcuts(companyId: string, open: { palette: () => void; cofounder: () => void }) {
  const router = useRouter();
  const pendingG = useRef<number>(0);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open.palette();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "i") {
        event.preventDefault();
        open.cofounder();
        return;
      }
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === "g") {
        pendingG.current = Date.now();
        return;
      }
      if (Date.now() - pendingG.current < 1200) {
        const item = ALL_NAV.find((n) => n.shortcut.endsWith(event.key.toUpperCase()));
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

