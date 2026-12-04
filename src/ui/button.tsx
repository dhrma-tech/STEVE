"use client";

import { forwardRef } from "react";
import { cn } from "./cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "quiet";
type Size = "sm" | "md";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-accent-ink hover:brightness-[1.06] active:brightness-95 border border-transparent",
  secondary: "bg-surface text-ink border border-field/60 hover:bg-surface-2",
  ghost: "text-ink-2 hover:text-ink hover:bg-surface-2 border border-transparent",
  danger: "bg-surface text-fail border border-fail/50 hover:bg-fail-soft",
  quiet: "text-accent-strong hover:underline underline-offset-2 border border-transparent px-0"
};
const SIZES: Record<Size, string> = { sm: "h-8 px-2.5 text-small gap-1.5", md: "h-9 px-3.5 text-body gap-2" };

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", busy = false, className, children, disabled, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap rounded-control font-medium transition-[background-color,color,filter,opacity] duration-150 disabled:opacity-50",
        VARIANTS[variant],
        variant !== "quiet" && SIZES[size],
        className
      )}
      {...props}
    >
      {busy ? <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </button>
  );
});
