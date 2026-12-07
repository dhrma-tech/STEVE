"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import type { PageContext } from "@/contracts/requests";
import { api } from "@/lib/client/api";
import { keys, useDepartments } from "@/lib/client/queries";

/** Which screen a path is, and the entity it shows. Mirrors the routes under /c/[companyId]. */
export function pageContextFor(pathname: string, search: URLSearchParams, companyId: string): PageContext {
  const [section = "", id] = pathname.replace(`/c/${companyId}`, "").split("/").filter(Boolean);
  const path = `${pathname}${search.size ? `?${search}` : ""}`.slice(0, 300);
  switch (section) {
    case "":
      return { kind: "home", path };
    case "inbox":
      return { kind: "inbox", path };
    case "work":
      return id ? { kind: "run", path, entityId: id } : { kind: search.get("tab") === "outputs" ? "outputs" : "work", path };
    case "outputs":
      return id ? { kind: "output", path, entityId: id } : { kind: "outputs", path };
    case "plans":
      return id ? { kind: "plan", path, entityId: id } : { kind: "home", path };
    case "team":
      return id ? { kind: "department", path, entityId: id } : { kind: "team", path };
    case "settings":
      return { kind: "settings", path };
    default:
      return { kind: "other", path };
  }
}

const NAMES: Record<PageContext["kind"], string> = {
  home: "Home",
  inbox: "Inbox",
  work: "Work · Runs",
  outputs: "Work · Outputs",
  run: "Run",
  output: "Output",
  plan: "Plan",
  team: "Team",
  department: "Department",
  settings: "Settings",
  other: "This page"
};

/**
 * The current screen as Cofounder sees it, with a human label ("Run · Write three taglines"). Entity titles come from
 * the same queries the page itself uses, so they are usually already cached.
 */
export function useCurrentPage(companyId: string): { page: PageContext; label: string } {
  const pathname = usePathname();
  const search = useSearchParams();
  const page = useMemo(() => pageContextFor(pathname, new URLSearchParams(search), companyId), [pathname, search, companyId]);
  const id = page.entityId ?? "";
  const run = useQuery({ queryKey: keys.run(companyId, id), queryFn: () => api.runs.get(companyId, id), enabled: page.kind === "run" && !!id });
  const artifact = useQuery({ queryKey: keys.artifact(companyId, id), queryFn: () => api.artifacts.get(companyId, id), enabled: page.kind === "output" && !!id });
  const plan = useQuery({ queryKey: keys.plan(companyId, id), queryFn: () => api.plans.get(companyId, id).then((r) => r.plan), enabled: page.kind === "plan" && !!id });
  const departments = useDepartments(companyId);

  const detail =
    page.kind === "run"
      ? run.data?.title
      : page.kind === "output"
        ? artifact.data?.title
        : page.kind === "plan"
          ? plan.data?.goal
          : page.kind === "department"
            ? departments.data?.find((d) => d.slug === id)?.name
            : undefined;
  return { page, label: detail ? `${NAMES[page.kind]} · ${detail}` : NAMES[page.kind] };
}

/** Openers that fit the screen. */
export function startersFor(kind: PageContext["kind"]): string[] {
  switch (kind) {
    case "run":
      return ["What did this run do, in plain words?", "Did anything go wrong here?", "What should happen next?"];
    case "output":
      return ["Review this output: what is weak?", "Summarise this in three bullets", "What would make this ready to ship?"];
    case "plan":
      return ["What are the risks in this plan?", "Is anything missing from these steps?", "Explain this plan's cost"];
    case "department":
      return ["What should this department work on next?", "What has this department delivered so far?"];
    case "inbox":
      return ["What here is safe to approve?", "Which of these matters most?"];
    case "work":
    case "outputs":
      return ["Summarise what the team did today", "Which outputs need my attention first?"];
    default:
      return ["What should we focus on this week?", "Where is the business plan weakest?", "Summarise what the team did today"];
  }
}
