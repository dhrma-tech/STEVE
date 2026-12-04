"use client";

import Link from "next/link";
import { cn } from "./cn";

/** Tabs that are links (every tab is a URL). `current` is the active value. */
export function LinkTabs({ items, current, label }: { items: Array<{ value: string; label: string; href: string; count?: number }>; current: string; label: string }) {
  return (
    <nav aria-label={label} className="-mb-px flex gap-5 overflow-x-auto border-b border-line">
      {items.map((item) => {
        const active = item.value === current;
        return (
          <Link
            key={item.value}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-small transition-colors",
              active ? "border-ink text-ink" : "border-transparent text-ink-3 hover:text-ink"
            )}
          >
            {item.label}
            {item.count ? <span className="rounded-full bg-surface-2 px-1.5 font-mono text-[0.6875rem] text-ink-2">{item.count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** Segmented control for in-place choices (not navigation). */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: Array<{ value: T; label: string }>; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-control border border-line bg-surface-2 p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-7 rounded-[4px] px-2.5 text-small transition-colors",
            value === option.value ? "bg-surface text-ink shadow-[0_1px_1px_rgb(0_0_0/0.06)]" : "text-ink-3 hover:text-ink"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
