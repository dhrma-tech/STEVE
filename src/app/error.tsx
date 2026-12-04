"use client";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-4">
      <div className="max-w-md">
        <h1 className="font-display text-display-l text-ink">Something broke on this page.</h1>
        <p className="mt-2 text-body text-ink-2">{error.message || "An unexpected error."}</p>
        {error.digest ? <p className="mt-2 font-mono text-small text-ink-3">ref {error.digest}</p> : null}
        <button onClick={reset} className="mt-6 text-small font-medium text-accent-strong underline underline-offset-2">
          Try again
        </button>
      </div>
    </div>
  );
}
