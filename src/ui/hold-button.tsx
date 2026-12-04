"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "./cn";

/**
 * For actions that contact people, spend money, publish, deploy or delete: press and hold (or hold Enter / Space)
 * for 700 ms. A single click or tap never fires it. Screen-reader users get a confirming second press instead.
 */
export function HoldButton({ onConfirm, children, className, disabled, holdMs = 700 }: { onConfirm: () => void; children: React.ReactNode; className?: string; disabled?: boolean; holdMs?: number }) {
  const [holding, setHolding] = useState(false);
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const start = () => {
    if (disabled) return;
    setHolding(true);
    timer.current = setTimeout(() => {
      setHolding(false);
      setArmed(false);
      onConfirm();
    }, holdMs);
  };
  const stop = () => {
    setHolding(false);
    if (timer.current) clearTimeout(timer.current);
  };
  useEffect(() => () => stop(), []);

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onKeyDown={(event) => {
        if ((event.key === "Enter" || event.key === " ") && !event.repeat) {
          event.preventDefault();
          start();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === "Enter" || event.key === " ") stop();
      }}
      onClick={(event) => {
        // Assistive tech "clicks" without pointer or key events: confirm with a second activation.
        if (event.detail === 0 && !holding) {
          if (armed) {
            setArmed(false);
            onConfirm();
          } else setArmed(true);
        }
      }}
      aria-describedby={undefined}
      className={cn(
        "relative inline-flex h-9 select-none items-center justify-center overflow-hidden rounded-control bg-ink px-3.5 text-body font-medium text-paper disabled:opacity-50",
        className
      )}
    >
      <span
        aria-hidden
        className="absolute inset-0 origin-left bg-accent"
        style={{ transform: "scaleX(0)", animation: holding ? `hold-fill ${holdMs}ms linear forwards` : undefined }}
      />
      <span className="relative">{armed ? "Press again to confirm" : children}</span>
      <span className="sr-only">{armed ? "" : " (press and hold to confirm)"}</span>
    </button>
  );
}
