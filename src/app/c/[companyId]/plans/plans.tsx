"use client";

import Link from "next/link";
import { Composer } from "@/features/composer";
import { Page, PageHeader, Section, useCompanyId } from "@/features/page";
import { PLAN_STATE } from "@/features/plan-state";
import { errorMessage } from "@/lib/client/api";
import { ago, cents } from "@/lib/client/format";
import { usePlans } from "@/lib/client/queries";
import { Empty, ErrorNote } from "@/ui/empty";
import { ListSkeleton } from "@/ui/skeleton";
import { StatePill } from "@/ui/state";

export function Plans() {
  const companyId = useCompanyId();
  const plans = usePlans(companyId);
  const list = plans.data?.plans ?? [];
  return (
    <Page>
      <PageHeader title="Plans" description="A goal becomes a plan: steps across departments, with owners, order and an estimated cost. Nothing runs until you approve it." />
      <Composer companyId={companyId} className="mt-6" placeholder="A goal for the company: “Launch the beta to our waitlist by Friday”" />
      <Section title="All plans">
        {plans.error ? <ErrorNote message={errorMessage(plans.error)} onRetry={() => void plans.refetch()} /> : null}
        {plans.isLoading ? <ListSkeleton rows={4} label="Loading plans" /> : null}
        {plans.data && list.length === 0 ? <Empty title="No plans yet.">Write a goal above. The Chief of Staff drafts the plan in a minute or two and asks for your review.</Empty> : null}
        <ul>
          {list.map((plan) => {
            const state = PLAN_STATE[plan.status] ?? PLAN_STATE.cancelled!;
            return (
              <li key={plan.id} className="enter border-b border-line">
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
                  <span className="hidden text-right text-small text-ink-3 sm:block">
                    {plan.estimatedCostCents ? `~${cents(plan.estimatedCostCents)}` : ago(plan.createdAt)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Section>
    </Page>
  );
}
