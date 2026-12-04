"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { ListArtifactsQuery, ListRunsQuery } from "@/contracts/requests";
import { api } from "./api";

/** Query keys and hooks for every read the app makes. Live updates invalidate these keys (see activity.tsx). */
export const keys = {
  session: ["session"] as const,
  company: (id: string) => ["company", id] as const,
  overview: (id: string) => ["overview", id] as const,
  runs: (id: string, query?: object) => ["runs", id, query ?? {}] as const,
  run: (id: string, runId: string) => ["run", id, runId] as const,
  approvals: (id: string) => ["approvals", id] as const,
  plans: (id: string) => ["plans", id] as const,
  plan: (id: string, planId: string) => ["plan", id, planId] as const,
  artifacts: (id: string, query?: object) => ["artifacts", id, query ?? {}] as const,
  artifact: (id: string, artifactId: string) => ["artifact", id, artifactId] as const,
  departments: (id: string) => ["departments", id] as const,
  agents: (id: string) => ["agents", id] as const,
  usage: (id: string, days: number) => ["usage", id, days] as const,
  threads: (id: string) => ["threads", id] as const,
  messages: (id: string, threadId: string) => ["messages", id, threadId] as const,
  policy: (id: string) => ["policy", id] as const,
  integrations: (id: string) => ["integrations", id] as const,
  memory: (id: string) => ["memory", id] as const
};

export const useIntegrations = (id: string) => useQuery({ queryKey: keys.integrations(id), queryFn: () => api.integrations.list(id) });
export const useMemory = (id: string) => useQuery({ queryKey: keys.memory(id), queryFn: () => api.memory.list(id) });
export const useSession = () => useQuery({ queryKey: keys.session, queryFn: () => api.auth.session(), staleTime: 60_000 });
export const useCompany = (id: string) => useQuery({ queryKey: keys.company(id), queryFn: () => api.companies.get(id) });
export const useOverview = (id: string) => useQuery({ queryKey: keys.overview(id), queryFn: () => api.companies.overview(id) });
export const useDepartments = (id: string) => useQuery({ queryKey: keys.departments(id), queryFn: () => api.departments.list(id) });
export const useAgents = (id: string) => useQuery({ queryKey: keys.agents(id), queryFn: () => api.agents.list(id) });
export const useApprovals = (id: string) => useQuery({ queryKey: keys.approvals(id), queryFn: () => api.approvals.inbox(id) });
export const usePlans = (id: string) => useQuery({ queryKey: keys.plans(id), queryFn: () => api.plans.list(id) });
const LIVE_PLAN = ["drafting", "running", "replanning", "reporting"];
/** Live plans also poll every 8 s: a step can change without a plan-level activity event. */
export const usePlan = (id: string, planId: string) =>
  useQuery({
    queryKey: keys.plan(id, planId),
    queryFn: () => api.plans.get(id, planId).then((r) => r.plan),
    refetchInterval: (query) => (LIVE_PLAN.includes(query.state.data?.status ?? "") ? 8000 : false)
  });
export const useRun = (id: string, runId: string) => useQuery({ queryKey: keys.run(id, runId), queryFn: () => api.runs.get(id, runId) });
export const useArtifact = (id: string, artifactId: string) => useQuery({ queryKey: keys.artifact(id, artifactId), queryFn: () => api.artifacts.get(id, artifactId) });
export const useUsage = (id: string, days: number) => useQuery({ queryKey: keys.usage(id, days), queryFn: () => api.companies.usage(id, days) });
export const useThreads = (id: string) => useQuery({ queryKey: keys.threads(id), queryFn: () => api.conversations.list(id) });
export const useMessages = (id: string, threadId: string) => useQuery({ queryKey: keys.messages(id, threadId), queryFn: () => api.conversations.messages(id, threadId) });
export const usePolicy = (id: string) => useQuery({ queryKey: keys.policy(id), queryFn: () => api.settings.policy(id) });

export function useRunsPages(id: string, query: Omit<ListRunsQuery, "cursor">) {
  return useInfiniteQuery({
    queryKey: keys.runs(id, query),
    queryFn: ({ pageParam }) => api.runs.list(id, { ...query, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor
  });
}

export function useArtifactPages(id: string, query: Omit<ListArtifactsQuery, "cursor">) {
  return useInfiniteQuery({
    queryKey: keys.artifacts(id, query),
    queryFn: ({ pageParam }) => api.artifacts.list(id, { ...query, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor
  });
}
