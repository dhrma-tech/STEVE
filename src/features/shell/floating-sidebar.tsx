"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/ui/cn";
import { NAV, SETTINGS_NAV } from "./nav";

/**
 * The desktop navigation: a floating panel that stays out of the way until the pointer reaches the left edge
 * (or keyboard focus enters it). Phones keep the top and bottom bars in AppShell.
 */

const OPEN_DELAY_MS = 70; // a brief dwell on the edge, so flicking past it does not open the panel
const CLOSE_DELAY_MS = 280; // grace period for a cursor that slips off the panel
const NEAR_EDGE_PX = 64; // the handle shows when the pointer comes this close to the edge

/** Lets menus inside the panel keep it open while their (portalled) content is showing. */
const SidebarLock = createContext<(locked: boolean) => void>(() => {});
export const useSidebarLock = () => useContext(SidebarLock);

type Props = {
  companyId: string;
  current: string;
  inboxCount: number;
  paused: boolean;
  onOpenPalette: () => void;
  header: React.ReactNode;
  footer: React.ReactNode;
};

export function FloatingSidebar({ companyId, current, inboxCount, paused, onOpenPalette, header, footer }: Props) {
  const [open, setOpen] = useState(false);
  const near = useNearLeftEdge(NEAR_EDGE_PX, !open);
  const panelRef = useRef<HTMLElement>(null);
  const hovered = useRef({ edge: false, panel: false });
  const focused = useRef(false);
  const locks = useRef(0);
  const openTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);

  const clearTimers = () => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
  };

  /** Close soon unless something still holds the panel open. */
  const settle = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    if (hovered.current.edge || hovered.current.panel || focused.current || locks.current > 0) return;
    closeTimer.current = window.setTimeout(() => {
      // Never leave focus on a link nobody can see.
      const active = document.activeElement as HTMLElement | null;
      if (active && panelRef.current?.contains(active)) active.blur();
      setOpen(false);
    }, CLOSE_DELAY_MS);
  }, []);

  const openNow = useCallback(() => {
    clearTimers();
    setOpen(true);
  }, []);

  const closeNow = useCallback(() => {
    clearTimers();
    hovered.current = { edge: false, panel: false };
    focused.current = false;
    setOpen(false);
  }, []);

  const lock = useCallback(
    (locked: boolean) => {
      locks.current = Math.max(0, locks.current + (locked ? 1 : -1));
      if (locked) window.clearTimeout(closeTimer.current);
      else settle();
    },
    [settle]
  );

  useEffect(() => () => clearTimers(), []);

  // Escape closes; a tap outside closes (touch screens have no "pointer left").
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || locks.current > 0) return;
      const inside = panelRef.current?.contains(document.activeElement);
      closeNow();
      if (inside) document.getElementById("main")?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" || locks.current > 0) return;
      if (!panelRef.current?.contains(event.target as Node)) closeNow();
    };
    // Moving the mouse outside the panel means the person is not navigating by keyboard (e.g. focus came back to a
    // menu trigger after Escape): focus left inside no longer holds the panel open.
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !focused.current || locks.current > 0) return;
      if (panelRef.current?.contains(event.target as Node)) return;
      focused.current = false;
      settle();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [open, closeNow, settle]);

  const waiting = inboxCount > 0 || paused;

  return (
    <SidebarLock.Provider value={lock}>
      {/* The edge: hover (or tap) to reveal. */}
      <div
        aria-hidden
        className="fixed inset-y-0 left-0 z-40 hidden w-3 md:block"
        onPointerEnter={(event) => {
          hovered.current.edge = true;
          window.clearTimeout(closeTimer.current);
          if (event.pointerType === "mouse") openTimer.current = window.setTimeout(openNow, OPEN_DELAY_MS);
        }}
        onPointerLeave={() => {
          hovered.current.edge = false;
          window.clearTimeout(openTimer.current);
          settle();
        }}
        onPointerDown={(event) => {
          if (event.pointerType !== "mouse") openNow();
        }}
      />

      {/* A quiet handle that appears as the pointer approaches, and a dot when something needs you. */}
      <div aria-hidden className={cn("sidebar-handle pointer-events-none fixed left-1.5 top-1/2 z-40 -translate-y-1/2", (near || open) && "is-near", open && "is-open")}>
        <span className="sidebar-handle-bar" />
        {waiting ? <span className="sidebar-handle-dot" /> : null}
      </div>

      <aside
        ref={panelRef}
        aria-label="Sidebar"
        data-state={open ? "open" : "closed"}
        className="sidebar-panel fixed bottom-2 left-2 top-2 z-40 hidden w-[248px] flex-col overflow-hidden rounded-panel border border-line bg-paper/95 shadow-float backdrop-blur-xl md:flex"
        onPointerEnter={() => {
          hovered.current.panel = true;
          window.clearTimeout(closeTimer.current);
        }}
        onPointerLeave={() => {
          // A mouse leaving means the person is not navigating by keyboard: focus left inside no longer holds it open.
          hovered.current.panel = false;
          focused.current = false;
          settle();
        }}
        onFocus={(event) => {
          // Only keyboard focus opens or holds the panel; a clicked link keeps focus and must not pin it open.
          if (!(event.target as HTMLElement).matches(":focus-visible")) return;
          focused.current = true;
          openNow();
        }}
        onBlur={(event) => {
          if (panelRef.current?.contains(event.relatedTarget as Node | null)) return;
          focused.current = false;
          settle();
        }}
      >
        <div className="sidebar-item px-3 pt-3" style={{ "--i": 0 } as React.CSSProperties}>
          {header}
        </div>
        <div className="sidebar-item px-3 pt-3" style={{ "--i": 1 } as React.CSSProperties}>
          <button
            onClick={() => {
              closeNow();
              onOpenPalette();
            }}
            className="flex h-8 w-full items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-small text-ink-3 transition-colors hover:border-field/60 hover:text-ink-2"
          >
            <Search size={14} aria-hidden />
            <span className="flex-1 text-left">Go to or hand off…</span>
          </button>
        </div>
        <SidebarNav companyId={companyId} current={current} inboxCount={inboxCount} open={open} />
        <div className="sidebar-item mt-auto flex flex-col gap-1 px-2 pb-2" style={{ "--i": NAV.length + 2 } as React.CSSProperties}>
          {paused ? (
            <Link href={`/c/${companyId}/settings`} className="mx-1 mb-1 flex items-center gap-2 rounded-control bg-needs-soft px-2 py-1.5 text-micro font-medium text-needs">
              <span className="h-1.5 w-1.5 rounded-full bg-needs" aria-hidden />
              Agents paused
            </Link>
          ) : null}
          <Link
            href={SETTINGS_NAV.href(companyId)}
            aria-current={current === SETTINGS_NAV.key ? "page" : undefined}
            className={cn(
              "group flex h-8 items-center gap-2.5 rounded-control px-2 text-small transition-colors duration-150",
              current === SETTINGS_NAV.key ? "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line)]" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
            )}
          >
            <SETTINGS_NAV.icon size={15} aria-hidden className={current === SETTINGS_NAV.key ? "text-ink" : "text-ink-3 group-hover:text-ink-2"} />
            <span className="flex-1">{SETTINGS_NAV.label}</span>
          </Link>
        </div>
        <div className="sidebar-item border-t border-line p-3" style={{ "--i": NAV.length + 3 } as React.CSSProperties}>
          {footer}
        </div>
      </aside>
    </SidebarLock.Provider>
  );
}

type Pill = { top: number; height: number };

/** Nav links with two sliding pills: one follows the pointer, one marks the current page. */
function SidebarNav({ companyId, current, inboxCount, open }: { companyId: string; current: string; inboxCount: number; open: boolean }) {
  const navRef = useRef<HTMLElement>(null);
  const links = useRef(new Map<string, HTMLAnchorElement>());
  const [active, setActive] = useState<Pill | null>(null);
  const [hover, setHover] = useState<Pill | null>(null);
  const [lastHover, setLastHover] = useState<Pill | null>(null);
  const [animate, setAnimate] = useState(false);

  const measure = useCallback((key: string): Pill | null => {
    const el = links.current.get(key);
    return el ? { top: el.offsetTop, height: el.offsetHeight } : null;
  }, []);

  // Place the active pill; enable sliding only after the first placement so it never flies in from the top.
  useLayoutEffect(() => {
    setActive(measure(current));
  }, [current, measure]);
  useEffect(() => {
    if (!active || animate) return;
    const frame = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(frame);
  }, [active, animate]);

  // Drop the hover pill when the panel closes so it does not linger on reopen.
  useEffect(() => {
    if (!open) setHover(null);
  }, [open]);

  const showHover = (key: string) => {
    const pill = measure(key);
    setHover(pill);
    if (pill) setLastHover(pill);
  };

  const hoverPill = hover ?? lastHover;

  return (
    <nav ref={navRef} aria-label="Main" className="relative mt-4 flex flex-col gap-0.5 px-2" onPointerLeave={() => setHover(null)}>
      {hoverPill ? (
        <span
          aria-hidden
          className={cn("sidebar-pill pointer-events-none absolute inset-x-2 rounded-control bg-surface-2", animate && "is-animated")}
          style={{ translate: `0 ${hoverPill.top}px`, height: hoverPill.height, opacity: hover ? 1 : 0 }}
        />
      ) : null}
      {active ? (
        <span
          aria-hidden
          className={cn("sidebar-pill pointer-events-none absolute inset-x-2 rounded-control bg-surface shadow-[inset_0_0_0_1px_var(--line)]", animate && "is-animated")}
          style={{ translate: `0 ${active.top}px`, height: active.height }}
        />
      ) : null}
      {NAV.map((item, index) => {
        const isActive = current === item.key;
        const count = item.key === "inbox" ? inboxCount : 0;
        return (
          <Link
            key={item.key}
            ref={(el) => {
              if (el) links.current.set(item.key, el);
              else links.current.delete(item.key);
            }}
            href={item.href(companyId)}
            aria-current={isActive ? "page" : undefined}
            onPointerEnter={() => showHover(item.key)}
            onFocus={() => showHover(item.key)}
            onBlur={() => setHover(null)}
            style={{ "--i": index + 2 } as React.CSSProperties}
            className={cn(
              "sidebar-item group relative flex h-8 items-center gap-2.5 rounded-control px-2 text-small transition-colors duration-150",
              isActive ? "text-ink" : "text-ink-2 hover:text-ink"
            )}
          >
            <item.icon size={15} aria-hidden className={cn("transition-colors duration-150", isActive ? "text-ink" : "text-ink-3 group-hover:text-ink-2")} />
            <span className="flex-1">{item.label}</span>
            {count > 0 ? (
              <span className="rounded-full bg-needs-soft px-1.5 font-mono text-[0.6875rem] font-medium text-needs" aria-label={`${count} waiting`}>
                {count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** True while a mouse pointer is within `px` of the left edge. Re-renders only when that changes. */
function useNearLeftEdge(px: number, enabled: boolean) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let last = false;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const x = event.clientX;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = x <= px;
        if (next !== last) {
          last = next;
          setNear(next);
        }
      });
    };
    const onLeave = () => {
      last = false;
      setNear(false);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [px, enabled]);
  return enabled && near;
}
