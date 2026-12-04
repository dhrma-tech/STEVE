"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { DepartmentGlyph } from "@/features/department-glyph";
import { handoffsFrom, Orbit } from "@/features/orbit";
import { Page, PageHeader, useCompanyId } from "@/features/page";
import { errorMessage } from "@/lib/client/api";
import { cents } from "@/lib/client/format";
import { useAgents, useDepartments, useOverview } from "@/lib/client/queries";
import { Empty, ErrorNote } from "@/ui/empty";
import { ListSkeleton, Skeleton } from "@/ui/skeleton";
import { StateDot } from "@/ui/state";

export function Team() {
  const companyId = useCompanyId();
  const router = useRouter();
  const params = useSearchParams();
  const departments = useDepartments(companyId);
  const overview = useOverview(companyId);
  const agents = useAgents(companyId);

  // Search results link to an agent: show its department.
  const agentId = params.get("agent");
  useEffect(() => {
    const agent = agentId ? agents.data?.find((a) => a.id === agentId) : undefined;
    if (agent) router.replace(`/c/${companyId}/team/${agent.department.slug}`);
  }, [agentId, agents.data, companyId, router]);

  const list = departments.data ?? [];
  return (
    <Page>
      <PageHeader title="Team" description="Eight departments, each with a charter and an agent that works to it. They hand work to each other; you set how far they may go." />
      {departments.error ? <div className="mt-6"><ErrorNote message={errorMessage(departments.error)} onRetry={() => void departments.refetch()} /></div> : null}
      {departments.data && list.length === 0 ? (
        <Empty title="The departments are not set up." action={<Link href={`/start?company=${companyId}`} className="text-small font-medium text-accent-strong underline">Run company setup</Link>} />
      ) : null}
      <div className="mt-6 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        <div className="order-2 lg:order-1">
          {departments.isLoading ? <ListSkeleton rows={8} label="Loading departments" /> : null}
          <ul className="border-t border-line">
            {list.map((department) => {
              const busy = department.stats.activeRuns > 0;
              return (
                <li key={department.slug} className="enter border-b border-line">
                  <Link href={`/c/${companyId}/team/${department.slug}`} className="group grid grid-cols-[24px_1fr_auto] items-start gap-x-3 py-4">
                    <DepartmentGlyph slug={department.slug} size={18} className={busy ? "mt-0.5 text-accent-strong" : "mt-0.5 text-ink-2"} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="text-body font-semibold text-ink group-hover:underline group-hover:underline-offset-2">{department.name}</span>
                        {busy ? <StateDot tone="running" label="Working" /> : null}
                        {department.stats.waitingRuns ? <StateDot tone="needs" label="Needs you" /> : null}
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-small text-ink-2">{department.mission}</span>
                    </span>
                    <span className="text-right text-small text-ink-3">
                      {busy ? <span className="block text-accent-strong">{department.stats.activeRuns} working</span> : <span className="block">Idle</span>}
                      {department.stats.artifactsToReview ? <span className="block text-needs">{department.stats.artifactsToReview} to review</span> : null}
                      <span className="block font-mono">{cents(department.stats.spentTodayCents)} today</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="order-1 lg:sticky lg:top-6 lg:order-2">
          {overview.data ? (
            <Orbit
              centerLabel={overview.data.company.name}
              handoffs={handoffsFrom(overview.data.activeRuns)}
              stations={overview.data.departments.map((d) => ({ slug: d.slug, name: d.name, activeRuns: d.activeRuns, waitingRuns: d.waitingRuns, href: `/c/${companyId}/team/${d.slug}` }))}
            />
          ) : (
            <Skeleton className="mx-auto aspect-square w-full max-w-[420px] rounded-full" />
          )}
        </div>
      </div>
    </Page>
  );
}
