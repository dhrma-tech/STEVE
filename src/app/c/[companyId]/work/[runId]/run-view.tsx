"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { RunDetail } from "@/contracts/domain";
import { ArtifactRow } from "@/features/artifact-row";
import { DepartmentGlyph } from "@/features/department-glyph";
import { Page, Section, useCompanyId } from "@/features/page";
import { RunRow } from "@/features/run-row";
import { buildTrace, FILTERS, matches, type TraceFilter } from "@/features/trace/model";
import { Timeline } from "@/features/trace/timeline";
import { useRunTrace } from "@/features/trace/use-trace";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { cents, elapsed, tokens } from "@/lib/client/format";
import { keys, useRun } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { cn } from "@/ui/cn";
import { DialogClose, DialogContent, DialogRoot } from "@/ui/dialog";
import { Empty, ErrorNote } from "@/ui/empty";
import { Textarea } from "@/ui/field";
import { Markdown } from "@/ui/markdown";
import { Skeleton } from "@/ui/skeleton";
import { RunState } from "@/ui/state";
import { toast } from "@/ui/toast";

const ACTIVE = ["queued", "running", "waiting_approval", "waiting_children"];

export function RunView({ runId }: { runId: string }) {
  const companyId = useCompanyId();
  const run = useRun(companyId, runId);
  const trace = useRunTrace(companyId, runId);
  const [filter, setFilter] = useState<TraceFilter>("all");
  const data = run.data;
  const active = data ? ACTIVE.includes(data.status) : false;
  const items = useMemo(() => buildTrace(trace.events, active), [trace.events, active]);
  const shown = useMemo(() => items.filter((item) => matches(item, filter)), [items, filter]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.value, items.filter((item) => matches(item, f.value)).length])), [items]);
  useTick(active);

  if (run.error) {
    const missing = run.error instanceof ApiError && run.error.status === 404;
    return (
      <Page>
        {missing ? (
          <Empty title="This run does not exist here." action={<Link href={`/c/${companyId}/work`} className="text-small text-accent-strong underline">All work</Link>}>
            It may belong to another company, or the link is wrong.
          </Empty>
        ) : (
          <ErrorNote message={errorMessage(run.error)} onRetry={() => void run.refetch()} />
        )}
      </Page>
    );
  }

  return (
    <Page className="max-w-[1280px]">
      <div className="flex items-center gap-3 text-small text-ink-3">
        <Link href={data?.parentRunId ? `/c/${companyId}/work/${data.parentRunId}` : `/c/${companyId}/work`} className="inline-flex items-center gap-1 hover:text-ink">
          <ArrowLeft size={14} aria-hidden /> {data?.parentRunId ? "Parent run" : "Work"}
        </Link>
        {data?.planId ? (
          <Link href={`/c/${companyId}/plans/${data.planId}`} className="hover:text-ink">
            Plan
          </Link>
        ) : null}
      </div>

      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          {data ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-small text-ink-2">
                <DepartmentGlyph slug={data.department?.slug ?? ""} size={14} />
                <span>{data.department?.name ?? "Company"}</span>
                <span aria-hidden className="text-ink-3">·</span>
                <span>{data.agent.name}</span>
              </div>
              <h1 className="mt-1.5 font-display text-display-m text-ink sm:text-display-l">{data.title}</h1>
            </>
          ) : (
            <Skeleton className="h-10 w-80" />
          )}
        </div>
        {data ? (
          <div className="flex items-center gap-2">
            <RunState status={data.status} waitingFor={data.waitingFor} className="h-7 px-2.5 text-small" />
            <RunActions run={data} companyId={companyId} />
          </div>
        ) : null}
      </header>

      {data?.status === "waiting_approval" && data.approvals.some((a) => a.status === "pending") ? (
        <Link href={`/c/${companyId}/inbox?focus=${data.approvals.find((a) => a.status === "pending")!.id}`} className="mt-5 flex items-center justify-between gap-3 rounded-panel border border-needs/40 bg-needs-soft/50 px-4 py-3 text-small">
          <span className="text-ink">
            <strong className="font-medium text-needs">Waiting for you.</strong> {data.approvals.find((a) => a.status === "pending")!.summary}
          </span>
          <span className="shrink-0 font-medium text-accent-strong">Decide</span>
        </Link>
      ) : null}

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          {data ? (
            <details className="group mb-5 rounded-panel border border-line bg-surface px-4 py-3" open={trace.events.length === 0}>
              <summary className="cursor-pointer list-none text-small text-ink-3 [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">Show the instruction</span>
                <span className="hidden group-open:inline">The instruction</span>
              </summary>
              <p className="mt-2 whitespace-pre-wrap text-body text-ink">{data.request}</p>
            </details>
          ) : null}

          <div className="sticky top-12 z-10 -mx-1 mb-2 flex items-center gap-1 overflow-x-auto bg-paper/95 px-1 py-2 backdrop-blur md:top-0" role="toolbar" aria-label="Filter the trace">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                aria-pressed={filter === f.value}
                className={cn("h-7 shrink-0 rounded-full px-2.5 text-small transition-colors", filter === f.value ? "bg-ink text-paper" : "text-ink-2 hover:bg-surface-2")}
              >
                {f.label}
                {f.value !== "all" && counts[f.value] ? <span className="ml-1 font-mono text-[0.6875rem] opacity-70">{counts[f.value]}</span> : null}
              </button>
            ))}
            <span className="ml-auto shrink-0 pl-2 text-micro text-ink-3" aria-live="polite">
              {trace.connection === "reconnecting" ? "Reconnecting…" : trace.connection === "live" && active ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="live-dot h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> Live
                </span>
              ) : null}
            </span>
          </div>

          {trace.connection === "connecting" && trace.events.length === 0 ? (
            <div className="flex flex-col gap-3 py-2" role="status">
              <span className="sr-only">Loading the trace…</span>
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : shown.length === 0 ? (
            <p className="py-6 text-small text-ink-3">{items.length === 0 ? (data?.status === "queued" ? "Queued. The trace starts when a worker picks it up." : "Nothing recorded yet.") : "Nothing of this kind in the trace."}</p>
          ) : (
            <Timeline items={shown} companyId={companyId} />
          )}

          {data && !active && data.output ? (
            <section className="mt-8 border-t border-line pt-6" aria-label="Result">
              <h2 className="font-display text-display-m text-ink">{data.status === "failed" ? "What happened" : "Result"}</h2>
              <Markdown className="mt-4">{data.output}</Markdown>
            </section>
          ) : null}
          {data?.error ? <ErrorNote title="The run failed" message={data.error} /> : null}
          {data && !active ? <Comment runId={data.id} companyId={companyId} /> : null}
        </div>

        <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          {data ? <Facts run={data} /> : <Skeleton className="h-64 w-full" />}
          {data?.children.length ? (
            <Section title={`Handoffs (${data.children.length})`} className="mt-8">
              <ul>
                {data.children.map((child) => (
                  <RunRow key={child.id} run={child} companyId={companyId} compact />
                ))}
              </ul>
            </Section>
          ) : null}
          {data?.artifacts.length ? (
            <Section title="Outputs" className="mt-8">
              <ul>
                {data.artifacts.map((artifact) => (
                  <ArtifactRow key={artifact.id} artifact={artifact} companyId={companyId} compact />
                ))}
              </ul>
            </Section>
          ) : null}
        </aside>
      </div>
    </Page>
  );
}

/** Re-render once a second while active so elapsed time moves. */
function useTick(active: boolean) {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
}

function Facts({ run }: { run: RunDetail }) {
  const rows: Array<[string, React.ReactNode]> = [
    ["Cost", <span key="c" className="font-mono">{cents(run.costCents)}</span>],
    ["Time", elapsed(run.startedAt ?? run.createdAt, run.finishedAt)],
    ["Tokens", <span key="t" className="font-mono">{tokens(run.tokensIn)} in · {tokens(run.tokensOut)} out</span>],
    ["Turns", run.turns],
    ["Tool calls", run.toolCalls],
    ["Model", <span key="m" className="font-mono text-small">{run.model.id ?? run.model.tier ?? "—"}</span>],
    ["Mode", run.mode.replace(/_/g, " ")]
  ];
  return (
    <div className="rounded-panel border border-line bg-surface p-4 text-small">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-3">{label}</dt>
            <dd className="text-right text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex items-center justify-between border-t border-line pt-2">
        <span className="truncate font-mono text-[0.6875rem] text-ink-3">{run.id}</span>
        <button
          aria-label="Copy run id"
          onClick={() => {
            void navigator.clipboard?.writeText(run.id);
            toast("Run id copied.");
          }}
          className="text-ink-3 hover:text-ink"
        >
          <Copy size={13} />
        </button>
      </div>
    </div>
  );
}

function RunActions({ run, companyId }: { run: RunDetail; companyId: string }) {
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.run(companyId, run.id) });
    void queryClient.invalidateQueries({ queryKey: ["runs", companyId] });
  };
  const stop = async () => {
    setBusy(true);
    try {
      await api.runs.cancel(companyId, run.id);
      toast("Stopped. Handoffs it started stop too.");
      setConfirm(false);
      refresh();
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  const retry = async () => {
    setBusy(true);
    try {
      await api.runs.retry(companyId, run.id);
      toast("Retrying.");
      refresh();
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {run.canCancel ? (
        <Button variant="danger" size="sm" onClick={() => setConfirm(true)}>
          Stop
        </Button>
      ) : null}
      {run.canRetry ? (
        <Button size="sm" busy={busy} onClick={retry}>
          Retry
        </Button>
      ) : null}
      <DialogRoot open={confirm} onOpenChange={setConfirm}>
        <DialogContent title="Stop this run?" description="The agent stops at its next step. Work it handed to other departments stops too. What it already produced stays.">
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost">Keep running</Button>
            </DialogClose>
            <Button variant="danger" busy={busy} onClick={stop}>
              Stop the run
            </Button>
          </div>
        </DialogContent>
      </DialogRoot>
    </>
  );
}

function Comment({ runId, companyId }: { runId: string; companyId: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await api.runs.comment(companyId, runId, text.trim());
      setText("");
      toast("Note saved on the run.");
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-8 border-t border-line pt-5">
      <label htmlFor="run-note" className="text-small font-medium text-ink">
        Leave a note on this run
      </label>
      <Textarea id="run-note" rows={2} value={text} onChange={(event) => setText(event.target.value)} className="mt-2" placeholder="For the record, or for the agent next time" />
      <Button size="sm" className="mt-2" busy={busy} disabled={!text.trim()} onClick={send}>
        Save note
      </Button>
    </div>
  );
}
