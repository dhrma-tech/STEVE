"use client";

import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { AlertTriangle, Check, ChevronRight, CircleDot, FileText, GitBranch, HelpCircle, ShieldAlert, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { cents, duration, tokens } from "@/lib/client/format";
import { cn } from "@/ui/cn";
import { Markdown } from "@/ui/markdown";
import { RiskBadge, RunState } from "@/ui/state";
import type { TraceItem } from "./model";

/** Above this many rows the timeline is virtualised; below it, plain DOM (simpler for find-in-page and readers). */
const VIRTUAL_FROM = 150;

export function Timeline({ items, companyId }: { items: TraceItem[]; companyId: string }) {
  if (items.length < VIRTUAL_FROM) {
    return (
      <ol className="relative">
        {items.map((item) => (
          <li key={item.key}>
            <Row item={item} companyId={companyId} />
          </li>
        ))}
      </ol>
    );
  }
  return <VirtualTimeline items={items} companyId={companyId} />;
}

function VirtualTimeline({ items, companyId }: { items: TraceItem[]; companyId: string }) {
  const listRef = useRef<HTMLOListElement>(null);
  const [offset, setOffset] = useState(0);
  useLayoutEffect(() => setOffset(listRef.current?.offsetTop ?? 0), []);
  const virtualizer = useWindowVirtualizer({ count: items.length, estimateSize: () => 40, overscan: 12, scrollMargin: offset });
  return (
    <ol ref={listRef} className="relative" style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((row) => (
        <li
          key={items[row.index]!.key}
          data-index={row.index}
          ref={virtualizer.measureElement}
          className="absolute inset-x-0"
          style={{ transform: `translateY(${row.start - virtualizer.options.scrollMargin}px)` }}
        >
          <Row item={items[row.index]!} companyId={companyId} />
        </li>
      ))}
    </ol>
  );
}

function Gutter({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "accent" | "needs" | "fail" | "done" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative z-[1] mt-[3px] flex h-5 w-5 shrink-0 items-center justify-center rounded-full border bg-paper",
        tone === "neutral" && "border-line-strong text-ink-3",
        tone === "accent" && "border-accent text-accent-strong",
        tone === "needs" && "border-needs text-needs",
        tone === "fail" && "border-fail text-fail",
        tone === "done" && "border-done text-done"
      )}
    >
      {children}
    </span>
  );
}

function Shell({ gutter, children, time }: { gutter: React.ReactNode; children: React.ReactNode; time: string }) {
  return (
    <div className="group relative flex gap-3 py-1.5 before:absolute before:bottom-0 before:left-[9.5px] before:top-0 before:w-px before:bg-line">
      {gutter}
      <div className="min-w-0 flex-1">{children}</div>
      <time dateTime={time} className="hidden shrink-0 pt-0.5 font-mono text-[0.6875rem] text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 sm:block">
        {new Date(time).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
      </time>
    </div>
  );
}

function Row({ item, companyId }: { item: TraceItem; companyId: string }) {
  switch (item.kind) {
    case "text":
      return (
        <Shell time={item.at} gutter={<Gutter tone={item.open ? "accent" : "neutral"}><CircleDot size={11} /></Gutter>}>
          <div className={cn("pb-1 text-ink", item.open && "stream-caret")}>
            <Markdown className="max-w-none text-[0.9375rem]">{item.text}</Markdown>
          </div>
        </Shell>
      );
    case "tool":
      return <ToolRow item={item} />;
    case "approval":
      return (
        <Shell time={item.at} gutter={<Gutter tone="needs"><ShieldAlert size={11} /></Gutter>}>
          <div className="rounded-control border border-needs/40 bg-needs-soft/40 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-small font-medium text-needs">Asked for approval</span>
              {item.risk ? <RiskBadge risk={item.risk} /> : null}
              <code className="font-mono text-small text-ink-2">{item.tool}</code>
              <Link href={`/c/${companyId}/inbox?focus=${item.approvalId}`} className="ml-auto text-small text-accent-strong hover:underline">
                Decide
              </Link>
            </div>
            {item.summary ? <p className="mt-1 text-small text-ink">{item.summary}</p> : null}
          </div>
        </Shell>
      );
    case "question":
      return (
        <Shell time={item.at} gutter={<Gutter tone={item.answered ? "done" : "needs"}><HelpCircle size={11} /></Gutter>}>
          <p className="text-small font-medium text-needs">Asked you</p>
          <p className="text-body text-ink">{item.question}</p>
          {item.answered ? (
            <p className="mt-1 text-small text-ink-2">
              You answered: <span className="text-ink">{item.answer ?? "(no answer)"}</span>
            </p>
          ) : (
            <Link href={`/c/${companyId}/inbox?focus=${item.approvalId}`} className="text-small text-accent-strong hover:underline">
              Answer in the inbox
            </Link>
          )}
        </Shell>
      );
    case "delegate":
      return (
        <Shell time={item.at} gutter={<Gutter tone={item.done ? "done" : "accent"}><GitBranch size={11} /></Gutter>}>
          <div className="rounded-control border border-line bg-surface px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-small text-ink-3">Handed to</span>
              <span className="text-small font-medium text-ink">{item.agentSlug.replace(/-/g, " ")}</span>
              {item.done ? <RunState status={item.done.status === "failed" ? "failed" : "completed"} /> : <RunState status="running" />}
              {item.done?.costCents !== undefined ? <span className="font-mono text-small text-ink-3">{cents(item.done.costCents)}</span> : null}
              {item.childRunId ? (
                <Link href={`/c/${companyId}/work/${item.childRunId}`} className="ml-auto text-small text-accent-strong hover:underline">
                  Open
                </Link>
              ) : null}
            </div>
            {item.objective ? <p className="mt-1 text-small text-ink-2">{item.objective}</p> : null}
            {item.done?.summary ? <p className="mt-1.5 line-clamp-3 border-t border-line pt-1.5 text-small text-ink">{item.done.summary}</p> : null}
          </div>
        </Shell>
      );
    case "usage":
      return (
        <Shell time={item.at} gutter={<Gutter><span className="text-[9px] font-semibold">¢</span></Gutter>}>
          <p className="flex flex-wrap gap-x-4 font-mono text-small text-ink-2">
            <span>{item.model}</span>
            <span>{tokens(item.tokensIn)} in</span>
            <span>{tokens(item.tokensOut)} out</span>
            <span>{duration(item.latencyMs)}</span>
            <span className="text-ink">{cents(item.costCents)}</span>
          </p>
        </Shell>
      );
    case "status":
      return (
        <Shell time={item.at} gutter={<Gutter><ChevronRight size={11} /></Gutter>}>
          <div className="flex flex-wrap items-center gap-2">
            <RunState status={item.status} />
            {item.reason ? <span className="text-small text-ink-3">{item.reason}</span> : null}
          </div>
        </Shell>
      );
    case "artifact":
      return (
        <Shell time={item.at} gutter={<Gutter tone="done"><FileText size={11} /></Gutter>}>
          <Link href={`/c/${companyId}/outputs/${item.artifactId}`} className="text-body text-ink underline-offset-2 hover:underline">
            <span className="text-small text-ink-3">Produced </span>
            {item.title}
          </Link>
        </Shell>
      );
    case "notice":
      return (
        <Shell time={item.at} gutter={<Gutter tone={item.tone === "fail" ? "fail" : item.tone === "done" ? "done" : "needs"}><AlertTriangle size={11} /></Gutter>}>
          <p className={cn("text-small font-medium", item.tone === "fail" ? "text-fail" : "text-needs")}>{item.title}</p>
          <p className="whitespace-pre-wrap text-small text-ink-2">{item.body}</p>
        </Shell>
      );
  }
}

function ToolRow({ item }: { item: Extract<TraceItem, { kind: "tool" }> }) {
  const [open, setOpen] = useState(false);
  const pending = item.success === null;
  const firstArg = Object.values(item.input).find((v) => typeof v === "string") as string | undefined;
  // Integration tools without credentials record the action instead of performing it (src/lib/integrations/mode.ts).
  const sandbox = !!item.output && item.output.includes("[sandbox]");
  const recorded = sandbox && item.output!.includes("Recorded, not sent");
  return (
    <Shell time={item.at} gutter={<Gutter tone={pending ? "accent" : item.success ? "neutral" : "fail"}>{pending ? <Wrench size={11} /> : item.success ? <Check size={11} /> : <X size={11} />}</Gutter>}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-6 w-full items-center gap-2 text-left">
        <code className={cn("shrink-0 font-mono text-small", item.success === false ? "text-fail" : "text-ink")}>{item.tool}</code>
        {firstArg ? <span className="min-w-0 truncate text-small text-ink-3">{firstArg}</span> : null}
        {pending ? <span className="live-dot ml-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-label="Running" /> : null}
        {sandbox ? (
          <span className="ml-1 inline-flex h-5 shrink-0 items-center rounded bg-wait-soft px-1.5 text-[0.6875rem] font-medium text-wait">
            {recorded ? "Sandbox · not sent" : "Sandbox · no live data"}
          </span>
        ) : null}
        <ChevronRight size={13} aria-hidden className={cn("ml-auto shrink-0 text-ink-3 transition-transform", open && "rotate-90")} />
      </button>
      {open ? (
        <div className="mt-1.5 grid gap-2 pb-1">
          <div>
            <p className="mb-1 text-micro uppercase tracking-[0.06em] text-ink-3">Input</p>
            <pre className="max-h-72 overflow-auto rounded-control bg-surface-2 p-2.5 font-mono text-[0.75rem] text-ink">{JSON.stringify(item.input, null, 2)}</pre>
          </div>
          {item.output !== null ? (
            <div>
              <p className="mb-1 text-micro uppercase tracking-[0.06em] text-ink-3">Output</p>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-control bg-surface-2 p-2.5 font-mono text-[0.75rem] text-ink">{item.output}</pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </Shell>
  );
}
