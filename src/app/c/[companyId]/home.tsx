"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArtifactRow } from "@/features/artifact-row";
import { Composer } from "@/features/composer";
import { Page, PageHeader, Section, useCompanyId } from "@/features/page";
import { PLAN_STATE } from "@/features/plan-state";
import { RunRow } from "@/features/run-row";
import { errorMessage } from "@/lib/client/api";
import { ago, cents } from "@/lib/client/format";
import { useApprovals, useOverview, usePlans } from "@/lib/client/queries";
import { ErrorNote } from "@/ui/empty";
import { ListSkeleton, Skeleton } from "@/ui/skeleton";
import { RiskBadge, StatePill } from "@/ui/state";

const FIRST_GOALS = [
  "Prepare a launch plan for our first public release",
  "Write a one-page positioning brief and three landing page headlines",
  "Find twenty potential first customers and draft an intro email for each segment"
];

/** Home: what needs the founder, work in progress, plans, and recent outputs. */
export function Home() {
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
        { n: data.counts.plansToReview, label: "plan to review", many: "plans to review", href: `/c/${companyId}#plans` },
        { n: data.counts.artifactsToReview, label: "output to review", many: "outputs to review", href: `/c/${companyId}/work?tab=outputs` },
        { n: data.counts.memoriesToReview, label: "learned fact to check", many: "learned facts to check", href: `/c/${companyId}/settings/memory` }
      ].filter((item) => item.n > 0)
    : [];
  const quiet = data && data.activeRuns.length === 0 && data.recentArtifacts.length <= 1 && data.plans.length === 0;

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

      <div>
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

          <PlansSection companyId={companyId} />

          <Section title="Recent outputs" action={<Link href={`/c/${companyId}/work?tab=outputs`} className="text-small text-accent-strong hover:underline">All outputs</Link>}>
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

      </div>
    </Page>
  );
}


const PLANS_SHOWN = 6;

/** Plans, newest first: a goal becomes steps across departments and waits for the founder's approval. */
function PlansSection({ companyId }: { companyId: string }) {
  const plans = usePlans(companyId);
  const [all, setAll] = useState(false);
  const list = plans.data?.plans ?? [];
  const shown = all ? list : list.slice(0, PLANS_SHOWN);

  // Links to /c/:id#plans arrive before the list renders: scroll once it has.
  useEffect(() => {
    if (plans.data && window.location.hash === "#plans") document.getElementById("plans")?.scrollIntoView({ block: "start" });
  }, [plans.data]);

  return (
    <Section
      id="plans"
      title="Plans"
      action={
        list.length > PLANS_SHOWN ? (
          <button onClick={() => setAll((v) => !v)} className="text-small text-accent-strong hover:underline">
            {all ? "Show fewer" : `All ${list.length}`}
          </button>
        ) : undefined
      }
    >
      {plans.error ? <ErrorNote message={errorMessage(plans.error)} onRetry={() => void plans.refetch()} /> : null}
      {plans.isLoading ? <ListSkeleton rows={3} label="Loading plans" /> : null}
      {plans.data && list.length === 0 ? (
        <p className="py-4 text-body text-ink-2">No plans yet. Write a goal above with “Plan a goal”: the Chief of Staff drafts the steps and asks for your review.</p>
      ) : null}
      <ul>
        {shown.map((plan) => {
          const state = PLAN_STATE[plan.status] ?? PLAN_STATE.cancelled!;
          return (
            <li key={plan.id} className="enter border-b border-line last:border-b-0">
              <Link href={`/c/${companyId}/plans/${plan.id}`} className="group grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[1fr_170px_110px_90px]">
                <span className="min-w-0">
                  <span className="block truncate text-body text-ink group-hover:underline group-hover:underline-offset-2">{plan.goal}</span>
                  {plan.outcome ? <span className="block truncate text-small text-ink-3">{plan.outcome}</span> : null}
                </span>
                <StatePill tone={state.tone} className="justify-self-end sm:justify-self-start">
                  {state.label}
                </StatePill>
                <span className="hidden text-small text-ink-2 sm:block">
                  {plan.steps ? (
                    <>
                      <span className="font-mono">{plan.done}</span>/<span className="font-mono">{plan.steps}</span> steps
                    </>
                  ) : (
                    "—"
                  )}
                </span>
                <span className="hidden text-right text-small text-ink-3 sm:block">{plan.estimatedCostCents ? `~${cents(plan.estimatedCostCents)}` : ago(plan.createdAt)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
