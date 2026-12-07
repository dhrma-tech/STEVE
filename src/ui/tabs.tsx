"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "./cn";

type Slot = { left: number; width: number };

/**
 * Position of the active item inside a row, for an indicator that glides between items. Sliding starts only after the
 * first placement, so the indicator never flies in from the left on load.
 */
function useIndicator(active: string) {
  const row = useRef<HTMLDivElement & HTMLElement>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [animate, setAnimate] = useState(false);
  useLayoutEffect(() => {
    const measure = () => {
      const el = row.current?.querySelector<HTMLElement>(`[data-value="${CSS.escape(active)}"]`);
      setSlot(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
    };
    measure();
    const frame = requestAnimationFrame(() => setAnimate(true));
    const observer = new ResizeObserver(measure);
    if (row.current) observer.observe(row.current);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [active]);
  return { row, slot, animate };
}

/** Tabs that are links (every tab is a URL). `current` is the active value. */
export function LinkTabs({ items, current, label }: { items: Array<{ value: string; label: string; href: string; count?: number }>; current: string; label: string }) {
  const { row, slot, animate } = useIndicator(current);
  return (
    <nav ref={row} aria-label={label} className="relative -mb-px flex gap-5 overflow-x-auto border-b border-line">
      {items.map((item) => {
        const active = item.value === current;
        return (
          <Link
            key={item.value}
            data-value={item.value}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn("flex h-10 shrink-0 items-center gap-1.5 text-small transition-colors duration-150", active ? "text-ink" : "text-ink-3 hover:text-ink")}
          >
            {item.label}
            {item.count ? <span className="rounded-full bg-surface-2 px-1.5 font-mono text-[0.6875rem] text-ink-2">{item.count}</span> : null}
          </Link>
        );
      })}
      {slot ? (
        <span
          aria-hidden
          className={cn("tab-indicator pointer-events-none absolute bottom-0 left-0 h-0.5 bg-ink", animate && "is-animated")}
          style={{ translate: `${slot.left}px 0`, width: slot.width }}
        />
      ) : null}
    </nav>
  );
}

/** Segmented control for in-place choices (not navigation). The selected thumb slides between options. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: Array<{ value: T; label: string }>; label: string }) {
  const { row, slot, animate } = useIndicator(value);
  return (
    <div ref={row} role="radiogroup" aria-label={label} className="relative inline-flex rounded-control border border-line bg-surface-2 p-0.5">
      {slot ? (
        <span
          aria-hidden
          className={cn("tab-indicator pointer-events-none absolute bottom-0.5 left-0 top-0.5 rounded-[4px] bg-surface shadow-[0_1px_1px_rgb(0_0_0/0.06)]", animate && "is-animated")}
          style={{ translate: `${slot.left}px 0`, width: slot.width }}
        />
      ) : null}
      {options.map((option) => (
        <button
          key={option.value}
          data-value={option.value}
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn("relative h-7 rounded-[4px] px-2.5 text-small transition-colors duration-150", value === option.value ? "text-ink" : "text-ink-3 hover:text-ink")}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
