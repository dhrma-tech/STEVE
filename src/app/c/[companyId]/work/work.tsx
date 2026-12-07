"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { DEPARTMENT_SLUGS, type DepartmentSlug } from "@/contracts/domain";
import { Page, PageHeader, useCompanyId } from "@/features/page";
import { RunRow } from "@/features/run-row";
import { api, errorMessage } from "@/lib/client/api";
import { useDepartments, useOverview, useRunsPages } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { Empty, ErrorNote } from "@/ui/empty";
import { Select } from "@/ui/field";
import { ListSkeleton } from "@/ui/skeleton";
import { Segmented } from "@/ui/tabs";
import { OutputsList } from "./outputs-list";

type Tab = "runs" | "outputs";
type State = "active" | "finished" | "all";

const DESCRIPTIONS: Record<Tab, string> = {
  runs: "Every run, newest first. Open one to watch it live, stop it or read its trace.",
  outputs: "What the departments produced. Accept it, or send it back with a note and the same agent revises it."
};

/** Work: the runs and what they produced, as two tabs of one page. */
export function Work() {
  const companyId = useCompanyId();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab: Tab = params.get("tab") === "outputs" ? "outputs" : "runs";
  const overview = useOverview(companyId);
  const toReview = overview.data?.counts.artifactsToReview ?? 0;

  // The tab's content fades up as it changes (not on first load; reduced motion skips it).
  const body = useRef<HTMLDivElement>(null);
  const previous = useRef(tab);
  useEffect(() => {
    if (previous.current === tab) return;
    previous.current = tab;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    body.current?.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  }, [tab]);

  return (
    <Page>
      <PageHeader title="Work" description={DESCRIPTIONS[tab]} />
      <div className="mt-6">
        <Segmented<Tab>
          label="Work view"
          value={tab}
          onChange={(value) => router.replace(value === "outputs" ? `${pathname}?tab=outputs` : pathname)}
          options={[
            { value: "runs", label: "Runs" },
            { value: "outputs", label: toReview ? `Outputs · ${toReview} to review` : "Outputs" }
          ]}
        />
      </div>
      <div ref={body}>{tab === "outputs" ? <OutputsList /> : <RunsList />}</div>
    </Page>
  );
}

/** Work → Runs, with state and department filters. Deep links (?session=, ?task=) open the run they name. */
function RunsList() {
  const companyId = useCompanyId();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const state = (params.get("state") as State | null) ?? "all";
  const departmentParam = params.get("department");
  const department = DEPARTMENT_SLUGS.includes(departmentParam as DepartmentSlug) ? (departmentParam as DepartmentSlug) : undefined;
  const sessionId = params.get("session");
  const taskId = params.get("task");
  const departments = useDepartments(companyId);

  const resolve = useQuery({
    queryKey: ["resolve-run", companyId, sessionId, taskId],
    queryFn: () => api.runs.list(companyId, { sessionId: sessionId ?? undefined, taskId: taskId ?? undefined, limit: 1 }),
    enabled: !!(sessionId || taskId)
  });
  useEffect(() => {
    const run = resolve.data?.items[0];
    if (run) router.replace(`/c/${companyId}/work/${run.id}`);
  }, [resolve.data, companyId, router]);

  const runs = useRunsPages(companyId, { state: state === "all" ? undefined : state, department, limit: 30 });
  const items = runs.data?.pages.flatMap((page) => page.items) ?? [];

  const setParam = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("session");
    next.delete("task");
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`);
  };

  if ((sessionId || taskId) && (resolve.isLoading || resolve.data?.items.length)) return <ListSkeleton rows={4} label="Opening the run" />;

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Segmented
          label="State"
          value={state}
          onChange={(value) => setParam("state", value === "all" ? undefined : value)}
          options={[
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "finished", label: "Finished" }
          ]}
        />
        <label className="flex items-center gap-2 text-small text-ink-2">
          <span className="sr-only sm:not-sr-only">Department</span>
          <Select value={department ?? ""} onChange={(event) => setParam("department", event.target.value || undefined)} className="h-8 w-44 text-small">
            <option value="">All departments</option>
            {(departments.data ?? []).map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
          </Select>
        </label>
      </div>

      <div className="mt-4">
        {runs.error ? <ErrorNote message={errorMessage(runs.error)} onRetry={() => void runs.refetch()} /> : null}
        {runs.isLoading ? <ListSkeleton rows={8} label="Loading work" /> : null}
        {runs.data && items.length === 0 ? (
          state === "all" && !department ? (
            <Empty title="No work yet.">Hand something to a department from Home, or ask your cofounder.</Empty>
          ) : (
            <Empty title="Nothing matches.">
              <button className="text-accent-strong underline underline-offset-2" onClick={() => router.replace(pathname)}>
                Clear the filters
              </button>
            </Empty>
          )
        ) : null}
        {items.length > 0 ? (
          <ul className="border-t border-line">
            {items.map((run) => (
              <RunRow key={run.id} run={run} companyId={companyId} />
            ))}
          </ul>
        ) : null}
        {runs.hasNextPage ? (
          <div className="mt-4">
            <Button size="sm" busy={runs.isFetchingNextPage} onClick={() => void runs.fetchNextPage()}>
              Load more
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}
