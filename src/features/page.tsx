"use client";

import { useParams } from "next/navigation";
import { cn } from "@/ui/cn";

/** The company id from the URL (every page under /c/[companyId]). */
export function useCompanyId(): string {
  const params = useParams<{ companyId: string }>();
  return params.companyId;
}

/** One serif title per page, an optional line under it, actions on the right. */
export function PageHeader({ title, description, actions, eyebrow, className }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode; className?: string }) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="min-w-0">
        {eyebrow ? <div className="mb-2 text-small text-ink-3">{eyebrow}</div> : null}
        <h1 className="font-display text-display-m text-ink sm:text-display-l">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-body text-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** Page frame: gutters 16/24/32, optional reading width. */
export function Page({ children, width = "wide", className }: { children: React.ReactNode; width?: "wide" | "reading" | "full"; className?: string }) {
  return (
    <div
      className={cn(
        "mx-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-8",
        width === "wide" && "max-w-[1180px]",
        width === "reading" && "max-w-[860px]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function Section({ title, action, children, className, id }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("mt-10 scroll-mt-6", className)} aria-label={title}>
      <div className="mb-2 flex items-baseline justify-between gap-4 border-b border-line pb-2">
        <h2 className="text-micro font-medium uppercase tracking-[0.06em] text-ink-3">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
