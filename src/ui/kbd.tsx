import { cn } from "./cn";

export function Kbd({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <kbd className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-surface px-1 font-mono text-[0.6875rem] text-ink-3", className)}>
      {children}
    </kbd>
  );
}
