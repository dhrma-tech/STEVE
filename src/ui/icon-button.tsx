"use client";

import { forwardRef } from "react";
import { cn } from "./cn";
import { Tooltip } from "./tooltip";

export type IconButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; shortcut?: string };

/** A square button with an icon, an aria-label and a tooltip that says the same thing. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton({ label, shortcut, className, children, ...props }, ref) {
  return (
    <Tooltip content={label} shortcut={shortcut}>
      <button
        ref={ref}
        aria-label={label}
        className={cn("inline-flex h-8 w-8 items-center justify-center rounded-control text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink", className)}
        {...props}
      >
        {children}
      </button>
    </Tooltip>
  );
});
