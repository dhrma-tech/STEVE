"use client";

import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DEPARTMENT_SLUGS, type ArtifactReviewStatus, type DepartmentSlug } from "@/contracts/domain";
import { ArtifactRow } from "@/features/artifact-row";
import { Page, PageHeader, useCompanyId } from "@/features/page";
import { api, errorMessage } from "@/lib/client/api";
import { useArtifactPages, useDepartments } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { Empty, ErrorNote } from "@/ui/empty";
import { Input, Select } from "@/ui/field";
import { ListSkeleton } from "@/ui/skeleton";
import { Segmented } from "@/ui/tabs";

type View = "review" | "all";

export function Outputs() {
  const companyId = useCompanyId();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = (params.get("view") as View | null) ?? "review";
  const departmentParam = params.get("department");
  const department = DEPARTMENT_SLUGS.includes(departmentParam as DepartmentSlug) ? (departmentParam as DepartmentSlug) : undefined;
  const fileId = params.get("file");
  const [q, setQ] = useState(params.get("q") ?? "");
  const [debounced, setDebounced] = useState(q);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const departments = useDepartments(companyId);

  // Links from notifications name a workspace file: open the output made from it.
  const resolve = useQuery({ queryKey: ["resolve-file", companyId, fileId], queryFn: () => api.artifacts.list(companyId, { fileId: fileId!, limit: 1 }), enabled: !!fileId });
  useEffect(() => {
    const artifact = resolve.data?.items[0];
    if (artifact) router.replace(`/c/${companyId}/outputs/${artifact.id}`);
  }, [resolve.data, companyId, router]);

  const reviewStatus: ArtifactReviewStatus | undefined = view === "review" ? "pending_review" : undefined;
  const artifacts = useArtifactPages(companyId, { reviewStatus, department, q: debounced || undefined, limit: 30 });
  const items = artifacts.data?.pages.flatMap((page) => page.items) ?? [];

  const setParam = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("file");
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`);
  };

  return (
    <Page>
      <PageHeader title="Outputs" description="What the departments produced. Accept it, or send it back with a note and the same agent revises it." />
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Segmented label="Show" value={view} onChange={(value) => setParam("view", value === "review" ? undefined : value)} options={[{ value: "review", label: "To review" }, { value: "all", label: "All" }]} />
        <Select aria-label="Department" value={department ?? ""} onChange={(event) => setParam("department", event.target.value || undefined)} className="h-8 w-44 text-small">
          <option value="">All departments</option>
          {(departments.data ?? []).map((d) => (
            <option key={d.slug} value={d.slug}>
              {d.name}
            </option>
          ))}
        </Select>
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
          <Input aria-label="Search outputs" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search titles" className="h-8 pl-8 text-small" />
        </div>
      </div>
      <div className="mt-4">
        {artifacts.error ? <ErrorNote message={errorMessage(artifacts.error)} onRetry={() => void artifacts.refetch()} /> : null}
        {artifacts.isLoading || resolve.isLoading ? <ListSkeleton rows={8} label="Loading outputs" /> : null}
        {artifacts.data && items.length === 0 ? (
          view === "review" && !department && !debounced ? (
            <Empty title="Nothing to review." action={<Button size="sm" onClick={() => setParam("view", "all")}>Show all outputs</Button>}>
              New work lands here when a department finishes it.
            </Empty>
          ) : (
            <Empty title="Nothing matches." />
          )
        ) : null}
        {items.length ? (
          <ul className="border-t border-line">
            {items.map((artifact) => (
              <ArtifactRow key={artifact.id} artifact={artifact} companyId={companyId} />
            ))}
          </ul>
        ) : null}
        {artifacts.hasNextPage ? (
          <Button size="sm" className="mt-4" busy={artifacts.isFetchingNextPage} onClick={() => void artifacts.fetchNextPage()}>
            Load more
          </Button>
        ) : null}
      </div>
    </Page>
  );
}
