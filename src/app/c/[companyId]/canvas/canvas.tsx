"use client";

import { handoffsFrom, Orbit } from "@/features/orbit";
import { Page, PageHeader, useCompanyId } from "@/features/page";
import { errorMessage } from "@/lib/client/api";
import { useOverview } from "@/lib/client/queries";
import { ErrorNote } from "@/ui/empty";
import { Skeleton } from "@/ui/skeleton";

/** The whole company as one live instrument: the eight departments on the ring, who is working, who needs you. */
export function CanvasView() {
  const companyId = useCompanyId();
  const overview = useOverview(companyId);
  const data = overview.data;
  const working = data?.departments.filter((d) => d.activeRuns > 0) ?? [];
  const waiting = data?.departments.reduce((n, d) => n + d.waitingRuns, 0) ?? 0;

  return (
    <Page className="flex min-h-[calc(100dvh-48px)] flex-col md:min-h-dvh">
      <PageHeader title="Canvas" description="The company at a glance. A marker appears on a department while its agent works; an arc shows work handed from one department to another." />
      {overview.error ? (
        <div className="mt-6">
          <ErrorNote message={errorMessage(overview.error)} onRetry={() => void overview.refetch()} />
        </div>
      ) : null}
      <div className="flex flex-1 flex-col items-center justify-center py-6">
        {data ? (
          <>
            <Orbit
              centerLabel={data.company.name}
              handoffs={handoffsFrom(data.activeRuns)}
              stations={data.departments.map((d) => ({ slug: d.slug, name: d.name, activeRuns: d.activeRuns, waitingRuns: d.waitingRuns, href: `/c/${companyId}/team/${d.slug}` }))}
              className="w-full max-w-[760px]"
            />
            <p className="mt-2 text-center text-body text-ink-2" aria-live="polite">
              {working.length ? `${working.map((d) => d.name).join(", ")} ${working.length === 1 ? "is" : "are"} working.` : "No department is working right now."}
              {waiting ? ` ${waiting} waiting on you.` : ""}
            </p>
          </>
        ) : (
          <Skeleton className="aspect-square w-full max-w-[560px] rounded-full" />
        )}
      </div>
    </Page>
  );
}
