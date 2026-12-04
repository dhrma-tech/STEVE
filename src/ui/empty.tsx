import { cn } from "./cn";

/** Empty states teach the next move: a serif line, one sentence, an action. */
export function Empty({ title, children, action, className }: { title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-start gap-2 py-10", className)}>
      <p className="font-display text-display-m text-ink">{title}</p>
      {children ? <div className="max-w-md text-body text-ink-2">{children}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorNote({ title = "This did not load", message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-panel border border-fail/30 bg-fail-soft/40 p-4">
      <p className="text-body font-medium text-fail">{title}</p>
      <p className="text-small text-ink-2">{message}</p>
      {onRetry ? (
        <button onClick={onRetry} className="text-small font-medium text-accent-strong underline underline-offset-2">
          Try again
        </button>
      ) : null}
    </div>
  );
}
