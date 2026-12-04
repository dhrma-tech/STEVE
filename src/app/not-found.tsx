import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-4">
      <div className="max-w-md">
        <p className="font-mono text-small text-ink-3">404</p>
        <h1 className="mt-3 font-display text-display-l text-ink">Nothing here.</h1>
        <p className="mt-2 text-body text-ink-2">The page moved, or the link was mistyped.</p>
        <Link href="/sign-in?continue=1" className="mt-6 inline-block text-small font-medium text-accent-strong underline underline-offset-2">
          Back to your workspace
        </Link>
      </div>
    </div>
  );
}
