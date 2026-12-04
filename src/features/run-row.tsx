"use client";

import Link from "next/link";
import type { RunSummary } from "@/contracts/domain";
import { ago, cents, elapsed } from "@/lib/client/format";
import { RunState } from "@/ui/state";
import { DepartmentGlyph } from "./department-glyph";

/** One run in a list: department mark, title, agent, state, cost, time. 40px rows, hairline, no cards. */
export function RunRow({ run, companyId, compact = false }: { run: RunSummary; companyId: string; compact?: boolean }) {
  const active = ["queued", "running", "waiting_approval", "waiting_children"].includes(run.status);
  return (
    <li className="enter border-b border-line">
      <Link href={`/c/${companyId}/work/${run.id}`} className={`group grid min-h-11 grid-cols-[18px_1fr_auto] items-center gap-x-3 gap-y-0.5 py-2 ${compact ? "" : "sm:grid-cols-[18px_1fr_150px_72px_88px]"}`}>
        <DepartmentGlyph slug={run.department?.slug ?? ""} size={15} className="text-ink-3" />
        <span className="min-w-0">
          <span className="block truncate text-body text-ink group-hover:underline group-hover:underline-offset-2">{run.title}</span>
          <span className="block truncate text-small text-ink-3">
            {run.agent.name}
            {run.childCount ? ` · ${run.childCount} handoff${run.childCount === 1 ? "" : "s"}` : ""}
            {run.pendingApprovals ? ` · ${run.pendingApprovals} waiting on you` : ""}
          </span>
        </span>
        <span className={compact ? "justify-self-end" : "justify-self-end sm:justify-self-start"}>
          <RunState status={run.status} waitingFor={run.waitingFor} />
        </span>
        <span className={compact ? "hidden" : "hidden text-right font-mono text-small text-ink-2 sm:block"}>{cents(run.costCents)}</span>
        <span className={compact ? "hidden" : "hidden text-right text-small text-ink-3 sm:block"}>{active ? elapsed(run.startedAt ?? run.createdAt) : ago(run.finishedAt ?? run.createdAt)}</span>
      </Link>
    </li>
  );
}
