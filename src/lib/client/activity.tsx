"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ActivityMessage } from "@/contracts/streams";
import { api } from "./api";

/**
 * One company-wide SSE subscription. Each message marks the matching queries stale (coalesced every 400 ms), so
 * every open list and summary stays current without polling.
 */
type ActivityState = { connected: boolean; pending: { approvals: number; questions: number } | null };
const ActivityContext = createContext<ActivityState>({ connected: false, pending: null });

export function useActivity() {
  return useContext(ActivityContext);
}

export function ActivityProvider({ companyId, children }: { companyId: string; children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<ActivityState>({ connected: false, pending: null });
  const dirty = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const flush = () => {
      timer.current = null;
      const groups = [...dirty.current];
      dirty.current.clear();
      for (const group of groups) {
        if (group.startsWith("run:")) void queryClient.invalidateQueries({ queryKey: ["run", companyId, group.slice(4)] });
        else if (group.startsWith("plan:")) void queryClient.invalidateQueries({ queryKey: ["plan", companyId, group.slice(5)] });
        else void queryClient.invalidateQueries({ queryKey: [group, companyId] });
      }
    };
    const mark = (...groups: string[]) => {
      groups.forEach((group) => dirty.current.add(group));
      if (!timer.current) timer.current = setTimeout(flush, 400);
    };
    const onMessage = (message: ActivityMessage) => {
      switch (message.type) {
        case "connected":
          setState((s) => ({ ...s, connected: true }));
          break;
        case "run":
          mark("runs", "overview", "departments", `run:${message.run.id}`);
          if (message.run.parentRunId) mark(`run:${message.run.parentRunId}`);
          break;
        case "artifact":
          mark("artifacts", "overview", "departments");
          if (message.artifact.runId) mark(`run:${message.artifact.runId}`);
          break;
        case "plan":
          mark("plans", "overview", `plan:${message.plan.id}`);
          break;
        case "inbox":
          setState((s) => ({ ...s, pending: { approvals: message.pendingApprovals, questions: message.pendingQuestions } }));
          mark("approvals", "overview");
          break;
      }
    };
    const unsubscribe = api.activity.stream(companyId, onMessage, () => setState((s) => ({ ...s, connected: false })));
    return () => {
      unsubscribe();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [companyId, queryClient]);

  return <ActivityContext.Provider value={state}>{children}</ActivityContext.Provider>;
}
