"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArtifactRow } from "@/features/artifact-row";
import { Composer } from "@/features/composer";
import { handoffsFrom, Orbit } from "@/features/orbit";
import { Page, PageHeader, Section, useCompanyId } from "@/features/page";
import { RunRow } from "@/features/run-row";
import { errorMessage } from "@/lib/client/api";
import { cents, plural } from "@/lib/client/format";
import { useApprovals, useOverview } from "@/lib/client/queries";
import { cn } from "@/ui/cn";
import { ErrorNote } from "@/ui/empty";
import { ListSkeleton, Skeleton } from "@/ui/skeleton";
import { RiskBadge } from "@/ui/state";

const FIRST_GOALS = [
  "Prepare a launch plan for our first public release",
  "Write a one-page positioning brief and three landing page headlines",
  "Find twenty potential first customers and draft an intro email for each segment"
];

export function Today() {
  const companyId = useCompanyId();
  const router = useRouter();
  const overview = useOverview(companyId);
  const approvals = useApprovals(companyId);
  const data = overview.data;
  const [seed, setSeed] = useState<{ text: string }>();

  useEffect(() => {
    if (data && data.company.status === "onboarding") router.replace(`/start?company=${companyId}`);
  }, [data, companyId, router]);

  if (overview.error) {
    return (
      <Page>
        <ErrorNote message={errorMessage(overview.error)} onRetry={() => void overview.refetch()} />
      </Page>
    );
  }

  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const needs = data
    ? [
        { n: data.counts.approvals, label: "approval", href: `/c/${companyId}/inbox` },
        { n: data.counts.questions, label: "question", href: `/c/${companyId}/inbox` },
        { n: data.counts.plansToReview, label: "plan to review", many: "plans to review", href: `/c/${companyId}/plans` },
        { n: data.counts.artifactsToReview, label: "output to review", many: "outputs to review", href: `/c/${companyId}/outputs` }
      ].filter((item) => item.n > 0)
    : [];
  const quiet = data && data.activeRuns.length === 0 && data.recentArtifacts.length <= 1 && data.plans.length === 0;
  const budgetShare = data && data.spend.dailyBudgetCents > 0 ? Math.min(1, data.spend.todayCents / data.spend.dailyBudgetCents) : 0;

  return (
    <Page>
      <PageHeader eyebrow={today} title={data ? data.company.name : <Skeleton className="h-9 w-64" />} />

      {data && !data.model.configured ? (
        <p className="mt-5 rounded-panel border border-needs/30 bg-needs-soft/50 px-4 py-3 text-small text-ink-2">
          <strong className="font-medium text-needs">No model is configured.</strong> Agents run on scripted demo answers. Set ANTHROPIC_API_KEY on the server for real work.
        </p>
      ) : null}
      {data?.spend.paused ? (
        <p className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-panel border border-needs/30 bg-needs-soft/50 px-4 py-3 text-small text-ink-2">
          <span>
            <strong className="font-medium text-needs">All agents are paused.</strong> Nothing new starts until you resume.
          </span>
          <Link href={`/c/${companyId}/settings`} className="font-medium text-accent-strong underline underline-offset-2">
            Resume in settings
          </Link>
        </p>
      ) : null}

      <Composer companyId={companyId} className="mt-6" seed={seed} />

      <div className="grid gap-x-12 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <Section title="Needs you" action={needs.length ? <Link href={`/c/${companyId}/inbox`} className="text-small text-accent-strong hover:underline">Open inbox</Link> : undefined}>
            {!data ? (
              <ListSkeleton rows={2} />
            ) : needs.length === 0 ? (
              <p className="py-4 text-body text-ink-2">Nothing is waiting on you.</p>
            ) : (
              <>
                <ul className="flex flex-wrap gap-x-6 gap-y-2 py-3">
                  {needs.map((item) => (
                    <li key={item.label}>
                      <Link href={item.href} className="group inline-flex items-baseline gap-1.5 text-body text-ink">
                        <span className="font-display text-[1.6rem] leading-none text-needs">{item.n}</span>
                        <span className="group-hover:underline group-hover:underline-offset-2">{item.n === 1 ? item.label : item.many ?? `${item.label}s`}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <ul>
                  {(approvals.data?.items ?? []).slice(0, 3).map((approval) => (
                    <li key={approval.id} className="border-t border-line">
                      <Link href={`/c/${companyId}/inbox?focus=${approval.id}`} className="group flex min-h-11 items-center gap-3 py-2">
                        <RiskBadge risk={approval.kind === "question" ? "question" : approval.risk} />
                        <span className="min-w-0 flex-1 truncate text-body text-ink group-hover:underline group-hover:underline-offset-2">{approval.summary}</span>
                        <span className="hidden text-small text-ink-3 sm:inline">{approval.agent?.name}</span>
                        <ArrowRight size={14} className="text-ink-3" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>

          <Section title="Working now" action={<Link href={`/c/${companyId}/work`} className="text-small text-accent-strong hover:underline">All work</Link>}>
            {!data ? (
              <ListSkeleton rows={3} />
            ) : data.activeRuns.length === 0 ? (
              <p className="py-4 text-body text-ink-2">No department is working. Hand something off above.</p>
            ) : (
              <ul>
                {data.activeRuns.slice(0, 8).map((run) => (
                  <RunRow key={run.id} run={run} companyId={companyId} />
                ))}
              </ul>
            )}
          </Section>

          {quiet ? (
            <Section title="Good first goals">
              <ul className="divide-y divide-line">
                {FIRST_GOALS.map((goal) => (
                  <li key={goal}>
                    <button onClick={() => setSeed({ text: goal })} className="group flex min-h-11 w-full items-center gap-3 py-2 text-left">
                      <span className="flex-1 text-body text-ink group-hover:underline group-hover:underline-offset-2">{goal}</span>
                      <span className="text-small text-ink-3">Use</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title="Recent outputs" action={<Link href={`/c/${companyId}/outputs`} className="text-small text-accent-strong hover:underline">All outputs</Link>}>
            {!data ? (
              <ListSkeleton rows={3} />
            ) : data.recentArtifacts.length === 0 ? (
              <p className="py-4 text-body text-ink-2">Outputs appear here as departments finish work.</p>
            ) : (
              <ul>
                {data.recentArtifacts.slice(0, 6).map((artifact) => (
                  <ArtifactRow key={artifact.id} artifact={artifact} companyId={companyId} />
                ))}
              </ul>
            )}
          </Section>
        </div>

        <aside className="min-w-0">
          <Section title="The team">
            {data ? (
              <Orbit
                size="compact"
                centerLabel={data.company.name}
                handoffs={handoffsFrom(data.activeRuns)}
                stations={data.departments.map((d) => ({ slug: d.slug, name: d.name, activeRuns: d.activeRuns, waitingRuns: d.waitingRuns, href: `/c/${companyId}/team/${d.slug}` }))}
                className="mx-auto max-w-[340px]"
              />
            ) : (
              <Skeleton className="mx-auto aspect-square w-full max-w-[300px] rounded-full" />
            )}
          </Section>
          {data ? (
            <Section title="Spend today">
              <p className="flex items-baseline justify-between py-2">
                <span className="font-display text-[1.6rem] text-ink">{cents(data.spend.todayCents)}</span>
                <span className="text-small text-ink-3">of {cents(data.spend.dailyBudgetCents)}</span>
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={0} aria-valuemax={data.spend.dailyBudgetCents} aria-valuenow={data.spend.todayCents} aria-label="Spend against today's budget">
                <div className={cn("h-full rounded-full transition-[width] duration-500", budgetShare > 0.85 ? "bg-fail" : "bg-accent")} style={{ width: `${budgetShare * 100}%` }} />
              </div>
              <p className="mt-2 text-small text-ink-3">
                {plural(data.counts.activeRuns, "run")} active ·{" "}
                <Link href={`/c/${companyId}/settings/usage`} className="text-accent-strong underline underline-offset-2">
                  Usage
                </Link>
              </p>
            </Section>
          ) : null}
        </aside>
      </div>
    </Page>
  );
}

