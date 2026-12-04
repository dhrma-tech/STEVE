"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Plan, PlanStep } from "@/contracts/domain";
import { DepartmentGlyph } from "@/features/department-glyph";
import { Page, Section, useCompanyId } from "@/features/page";
import { layers, PLAN_STATE, STEP_STATE } from "@/features/plan-state";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { cents, duration, elapsed } from "@/lib/client/format";
import { keys, useAgents, usePlan } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { cn } from "@/ui/cn";
import { DialogClose, DialogContent, DialogRoot } from "@/ui/dialog";
import { Empty, ErrorNote } from "@/ui/empty";
import { Select } from "@/ui/field";
import { Markdown } from "@/ui/markdown";
import { Skeleton } from "@/ui/skeleton";
import { StatePill } from "@/ui/state";
import { toast } from "@/ui/toast";

const LIVE = ["drafting", "running", "replanning", "reporting"];

export function PlanView({ planId }: { planId: string }) {
  const companyId = useCompanyId();
  const plan = usePlan(companyId, planId);
  const data = plan.data;

  if (plan.error) {
    return (
      <Page>
        {plan.error instanceof ApiError && plan.error.status === 404 ? <Empty title="This plan does not exist here." /> : <ErrorNote message={errorMessage(plan.error)} onRetry={() => void plan.refetch()} />}
      </Page>
    );
  }

  const state = data ? PLAN_STATE[data.status] ?? PLAN_STATE.cancelled! : null;
  const done = data?.nodes.filter((n) => n.status === "done").length ?? 0;
  return (
    <Page>
      <Link href={`/c/${companyId}/plans`} className="inline-flex items-center gap-1 text-small text-ink-3 hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> Plans
      </Link>
      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-3xl">
          {data ? <h1 className="font-display text-display-m text-ink sm:text-display-l">{data.goal}</h1> : <Skeleton className="h-10 w-96" />}
          {data?.outcome ? <p className="mt-2 text-body text-ink-2">{data.outcome}</p> : null}
        </div>
        {data && state ? <StatePill tone={state.tone} className="h-7 px-2.5 text-small">{state.label}</StatePill> : null}
      </header>

      {data ? (
        <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-2 text-small">
          <Fact label="Steps" value={data.nodes.length ? `${done} of ${data.nodes.length} done` : "—"} />
          <Fact label="Estimate" value={data.estimatedCostCents ? `~${cents(data.estimatedCostCents)} · ~${duration(data.estimatedMinutes * 60_000)}` : "—"} />
          <Fact label="Spent" value={cents(data.costCents)} />
          <Fact label="Departments" value={data.departments.length ? data.departments.join(", ") : "—"} />
          {data.approvedAt ? <Fact label="Running for" value={elapsed(data.approvedAt, data.finishedAt)} /> : null}
          {data.version > 1 ? <Fact label="Version" value={`${data.version} (replanned ${data.replanCount}×)`} /> : null}
        </dl>
      ) : null}

      {data?.status === "drafting" ? (
        <p className="mt-6 flex items-center gap-2 rounded-panel border border-line bg-surface px-4 py-3 text-body text-ink-2">
          <span className="live-dot h-2 w-2 rounded-full bg-accent" aria-hidden />
          The Chief of Staff is drafting the plan.
          {data.planningSessionId ? (
            <Link href={`/c/${companyId}/work?session=${data.planningSessionId}`} className="ml-auto text-small text-accent-strong hover:underline">
              Watch
            </Link>
          ) : null}
        </p>
      ) : null}
      {data?.status === "proposed" ? <Review plan={data} companyId={companyId} /> : null}
      {data?.errorMessage ? <div className="mt-6"><ErrorNote title="The plan stopped" message={data.errorMessage} /></div> : null}
      {data && LIVE.includes(data.status) && data.status !== "drafting" ? <CancelPlan plan={data} companyId={companyId} /> : null}

      {data?.reportText ? (
        <Section title="Report">
          <Markdown className="py-3">{data.reportText}</Markdown>
        </Section>
      ) : null}

      {data?.nodes.length ? (
        <Section title="Steps">
          <StepGraph plan={data} companyId={companyId} />
        </Section>
      ) : null}
      {data?.summary && !data.reportText ? (
        <Section title="Why this plan">
          <Markdown className="py-3">{data.summary}</Markdown>
        </Section>
      ) : null}
    </Page>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-micro uppercase tracking-[0.06em] text-ink-3">{label}</dt>
      <dd className="mt-0.5 text-ink">{value}</dd>
    </div>
  );
}

function Review({ plan, companyId }: { plan: Plan; companyId: string }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"approve" | "cancel" | null>(null);
  const act = async (what: "approve" | "cancel") => {
    setBusy(what);
    try {
      if (what === "approve") await api.plans.approve(companyId, plan.id);
      else await api.plans.cancel(companyId, plan.id);
      toast(what === "approve" ? "Approved. The first steps are starting." : "Plan discarded.");
      await queryClient.invalidateQueries({ queryKey: keys.plan(companyId, plan.id) });
      void queryClient.invalidateQueries({ queryKey: keys.plans(companyId) });
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-panel border border-needs/40 bg-needs-soft/40 px-4 py-4">
      <p className="max-w-xl text-body text-ink">
        Review the steps below. Approving starts them in order; each step that sends, spends, publishes or deletes still asks you first.
      </p>
      <div className="flex gap-2">
        <Button variant="ghost" busy={busy === "cancel"} disabled={!!busy} onClick={() => act("cancel")}>
          Discard
        </Button>
        <Button variant="primary" busy={busy === "approve"} disabled={!!busy} onClick={() => act("approve")}>
          Approve and start{plan.estimatedCostCents ? ` · ~${cents(plan.estimatedCostCents)}` : ""}
        </Button>
      </div>
    </div>
  );
}

function CancelPlan({ plan, companyId }: { plan: Plan; companyId: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-5">
      <Button variant="danger" size="sm" onClick={() => setOpen(true)}>
        Cancel the plan
      </Button>
      <DialogRoot open={open} onOpenChange={setOpen}>
        <DialogContent title="Cancel this plan?" description="Running steps stop at their next step and nothing new starts. Finished outputs stay.">
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost">Keep going</Button>
            </DialogClose>
            <Button
              variant="danger"
              busy={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api.plans.cancel(companyId, plan.id);
                  await queryClient.invalidateQueries({ queryKey: keys.plan(companyId, plan.id) });
                  setOpen(false);
                } catch (error) {
                  toast(errorMessage(error), { tone: "error" });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Cancel the plan
            </Button>
          </div>
        </DialogContent>
      </DialogRoot>
    </div>
  );
}

function StepGraph({ plan, companyId }: { plan: Plan; companyId: string }) {
  const grouped = layers(plan.nodes);
  return (
    <ol className="flex flex-col gap-4 py-3">
      {grouped.map((layer, index) => (
        <li key={index} className="grid gap-3 md:grid-cols-[48px_1fr]">
          <div className="hidden pt-3 font-mono text-small text-ink-3 md:block">{String(index + 1).padStart(2, "0")}</div>
          <ul className={cn("grid gap-3", layer.length > 1 && "sm:grid-cols-2", layer.length > 2 && "xl:grid-cols-3")}>
            {layer.map((step) => (
              <li key={step.id}>
                <StepCard step={step} plan={plan} companyId={companyId} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function StepCard({ step, plan, companyId }: { step: PlanStep; plan: Plan; companyId: string }) {
  const queryClient = useQueryClient();
  const state = STEP_STATE[step.status] ?? STEP_STATE.pending!;
  const [reassign, setReassign] = useState(false);
  const [busy, setBusy] = useState(false);
  const agents = useAgents(companyId);
  const [agentId, setAgentId] = useState("");
  const after = plan.nodes.filter((n) => step.dependsOn.includes(n.key)).map((n) => n.title);

  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await fn();
      toast(message);
      await queryClient.invalidateQueries({ queryKey: keys.plan(companyId, plan.id) });
      setReassign(false);
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={cn("h-full rounded-panel border bg-surface p-4 transition-colors", step.status === "running" ? "border-accent/50" : step.status === "failed" ? "border-fail/40" : "border-line")}>
      <div className="flex items-center gap-2 text-small text-ink-2">
        <DepartmentGlyph slug={step.department?.slug ?? ""} size={14} />
        <span className="truncate">{step.department?.name ?? "—"}</span>
        <StatePill tone={state.tone} className="ml-auto">
          {state.label}
        </StatePill>
      </div>
      <h3 className="mt-2 text-body font-semibold text-ink">{step.title}</h3>
      <p className="mt-1 line-clamp-3 text-small text-ink-2">{step.description}</p>
      {after.length ? <p className="mt-2 text-small text-ink-3">After: {after.join(", ")}</p> : null}
      {step.acceptanceCriteria.length ? (
        <details className="mt-2 text-small">
          <summary className="cursor-pointer text-ink-3">Done when ({step.acceptanceCriteria.length})</summary>
          <ul className="mt-1 list-disc pl-4 text-ink-2">
            {step.acceptanceCriteria.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {step.result?.summary ? <p className="mt-2 border-t border-line pt-2 text-small text-ink">{step.result.summary}</p> : null}
      {step.reviewResult && step.reviewResult.verdict !== "skipped" ? (
        <p className={cn("mt-1 text-small", step.reviewResult.verdict === "pass" ? "text-done" : "text-fail")}>Review: {step.reviewResult.summary}</p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-ink-3">
        <span className="font-mono">~{cents(step.estimatedCostCents)}</span>
        {step.attempts > 1 ? <span>{step.attempts} attempts</span> : null}
        {step.riskHotspots.length ? <span className="text-needs">Risk: {step.riskHotspots.join(", ")}</span> : null}
        {step.sessionId ? (
          <Link href={`/c/${companyId}/work?session=${step.sessionId}`} className="ml-auto text-accent-strong hover:underline">
            Open run
          </Link>
        ) : null}
      </div>
      {step.status === "failed" ? (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          <Button size="sm" busy={busy} onClick={() => run(() => api.plans.retryStep(companyId, plan.id, step.id), "Retrying the step.")}>
            Retry
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setReassign((r) => !r)}>
            Reassign
          </Button>
        </div>
      ) : null}
      {reassign ? (
        <div className="mt-2 flex gap-2">
          <Select aria-label="Agent" value={agentId} onChange={(event) => setAgentId(event.target.value)} className="h-8 text-small">
            <option value="">Choose an agent</option>
            {(agents.data ?? []).filter((a) => a.status !== "archived").map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name} · {agent.department.name}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="primary" disabled={!agentId} busy={busy} onClick={() => run(() => api.plans.reassignStep(companyId, plan.id, step.id, agentId), "Reassigned.")}>
            Move
          </Button>
        </div>
      ) : null}
    </article>
  );
}
