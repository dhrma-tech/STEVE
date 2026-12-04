"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Approval } from "@/contracts/domain";
import { DepartmentGlyph } from "@/features/department-glyph";
import { Page, PageHeader, useCompanyId } from "@/features/page";
import { api, errorMessage } from "@/lib/client/api";
import { ago } from "@/lib/client/format";
import { keys, useApprovals } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { cn } from "@/ui/cn";
import { Empty, ErrorNote } from "@/ui/empty";
import { Select, Textarea } from "@/ui/field";
import { HoldButton } from "@/ui/hold-button";
import { Kbd } from "@/ui/kbd";
import { ListSkeleton } from "@/ui/skeleton";
import { RiskBadge } from "@/ui/state";
import { toast } from "@/ui/toast";

/** Classes that must never go through on a single click or key press. */
const DELIBERATE = new Set(["external_comms", "spend", "destructive", "external_write"]);
type Receipt = { id: string; text: string; tone: "done" | "fail" };

export function Inbox() {
  const companyId = useCompanyId();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const inbox = useApprovals(companyId);
  const [focusId, setFocusId] = useState<string | null>(params.get("focus"));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);

  const items = useMemo(() => (inbox.data?.items ?? []).filter((item) => item.status === "pending" && !hidden.has(item.id)), [inbox.data, hidden]);
  const focused = items.find((item) => item.id === focusId) ?? items[0] ?? null;
  const isAdmin = inbox.data ? ["owner", "admin"].includes(inbox.data.role) : false;
  const canDecide = inbox.data ? inbox.data.role !== "viewer" : false;

  /** The decided item collapses into a one-line receipt, then leaves. */
  const settle = (approval: Approval, text: string, tone: Receipt["tone"]) => {
    const index = items.findIndex((item) => item.id === approval.id);
    const next = items[index + 1] ?? items[index - 1] ?? null;
    setHidden((h) => new Set(h).add(approval.id));
    setReceipts((r) => [{ id: approval.id, text: `${text}: ${approval.summary}`, tone }, ...r].slice(0, 4));
    setFocusId(next?.id ?? null);
    setTimeout(() => setReceipts((r) => r.filter((x) => x.id !== approval.id)), 6000);
    void queryClient.invalidateQueries({ queryKey: keys.approvals(companyId) });
    void queryClient.invalidateQueries({ queryKey: keys.overview(companyId) });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || event.metaKey || event.ctrlKey || event.altKey) return;
      const index = focused ? items.indexOf(focused) : -1;
      if (event.key === "j" || event.key === "ArrowDown") {
        event.preventDefault();
        setFocusId(items[Math.min(items.length - 1, index + 1)]?.id ?? null);
      } else if (event.key === "k" || event.key === "ArrowUp") {
        event.preventDefault();
        setFocusId(items[Math.max(0, index - 1)]?.id ?? null);
      } else if (event.key === "a" && focused && focused.kind === "tool" && canDecide) {
        event.preventDefault();
        document.getElementById("approve-focused")?.focus();
        if (DELIBERATE.has(focused.risk)) toast("This one contacts people, spends, publishes or deletes: hold the button to approve.");
        else document.getElementById("approve-focused")?.click();
      } else if (event.key === "d" && focused && focused.kind === "tool" && canDecide) {
        event.preventDefault();
        document.getElementById("deny-focused")?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, focused, canDecide]);

  const batchable = items.filter((item) => item.batchable);
  const approveSelected = async () => {
    setBatchBusy(true);
    try {
      const result = await api.approvals.batchApprove(companyId, [...selected]);
      for (const id of result.approved) {
        const approval = items.find((item) => item.id === id);
        if (approval) settle(approval, "Approved", "done");
      }
      if (result.skipped.length) toast(`${result.skipped.length} skipped: ${result.skipped[0]!.reason}`);
      setSelected(new Set());
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <Page>
      <PageHeader
        title="Inbox"
        description="What the team needs from you: approvals for actions that leave the company, and questions only you can answer."
        actions={
          selected.size > 0 ? (
            <Button variant="primary" size="sm" busy={batchBusy} onClick={approveSelected}>
              Approve {selected.size} selected
            </Button>
          ) : null
        }
      />

      <div aria-live="polite" className="mt-4 flex flex-col gap-1">
        {receipts.map((receipt) => (
          <p key={receipt.id} className={cn("enter flex items-center gap-2 truncate text-small", receipt.tone === "done" ? "text-done" : "text-fail")}>
            {receipt.tone === "done" ? <Check size={14} aria-hidden /> : <X size={14} aria-hidden />}
            <span className="truncate">{receipt.text}</span>
          </p>
        ))}
      </div>

      {inbox.error ? <ErrorNote message={errorMessage(inbox.error)} onRetry={() => void inbox.refetch()} /> : null}
      {inbox.isLoading ? <ListSkeleton rows={4} label="Loading the inbox" /> : null}
      {inbox.data && items.length === 0 ? (
        <Empty title="Nothing needs you.">The team will ask here before it sends, spends, publishes, deploys or deletes anything.</Empty>
      ) : null}

      {items.length > 0 ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
          <div>
            <div className="mb-2 flex items-center justify-between text-small text-ink-3">
              <span>{items.length} waiting</span>
              <span className="hidden items-center gap-1 lg:flex">
                <Kbd>J</Kbd>
                <Kbd>K</Kbd> move · <Kbd>A</Kbd> approve · <Kbd>D</Kbd> deny
              </span>
            </div>
            <ul aria-label="Waiting for you" className="border-t border-line">
              {items.map((item) => {
                const active = focused?.id === item.id;
                return (
                  <li key={item.id} className={cn("enter flex items-start gap-2 border-b border-line", active && "bg-surface")}>
                    {item.batchable && canDecide ? (
                      <input
                        type="checkbox"
                        aria-label={`Select: ${item.summary}`}
                        checked={selected.has(item.id)}
                        onChange={(event) =>
                          setSelected((s) => {
                            const next = new Set(s);
                            if (event.target.checked) next.add(item.id);
                            else next.delete(item.id);
                            return next;
                          })
                        }
                        className="ml-2 mt-3.5 h-4 w-4 accent-[var(--accent)]"
                      />
                    ) : (
                      <span className="ml-2 w-4" aria-hidden />
                    )}
                    <button onClick={() => setFocusId(item.id)} aria-current={active ? "true" : undefined} className={cn("min-w-0 flex-1 py-2.5 pr-3 text-left", active && "shadow-[inset_2px_0_0_var(--accent)]")}>
                      <span className="flex items-center gap-2">
                        <RiskBadge risk={item.kind === "question" ? "question" : item.risk} />
                        <span className="truncate text-small text-ink-3">
                          {item.agent?.name} · {ago(item.createdAt)}
                        </span>
                      </span>
                      <span className="mt-1 line-clamp-2 block text-body text-ink">{item.summary}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {batchable.length > 1 && selected.size === 0 && canDecide ? (
              <button onClick={() => setSelected(new Set(batchable.map((item) => item.id)))} className="mt-2 text-small text-accent-strong hover:underline">
                Select the {batchable.length} low-risk items
              </button>
            ) : null}
          </div>
          {focused ? <Decision key={focused.id} approval={focused} companyId={companyId} isAdmin={isAdmin} canDecide={canDecide} onSettled={settle} /> : null}
        </div>
      ) : null}
    </Page>
  );
}

function Decision({ approval, companyId, isAdmin, canDecide, onSettled }: { approval: Approval; companyId: string; isAdmin: boolean; canDecide: boolean; onSettled: (a: Approval, text: string, tone: "done" | "fail") => void }) {
  const [scope, setScope] = useState<"once" | "run" | "always">("once");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => JSON.stringify(approval.payload, null, 2));
  const [draftError, setDraftError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [answer, setAnswer] = useState("");
  const deliberate = DELIBERATE.has(approval.risk) || approval.alwaysAsk;

  const decide = async (action: "approve" | "deny") => {
    let editedInput: Record<string, unknown> | null = null;
    if (action === "approve" && editing) {
      try {
        editedInput = JSON.parse(draft) as Record<string, unknown>;
        setDraftError(null);
      } catch {
        setDraftError("This is not valid JSON.");
        return;
      }
    }
    setBusy(action);
    try {
      await api.approvals.decide(companyId, approval.id, { action, scope: action === "approve" ? scope : "once", editedInput });
      onSettled(approval, action === "approve" ? (editing ? "Approved with your edits" : "Approved") : "Denied", action === "approve" ? "done" : "fail");
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
      setBusy(null);
    }
  };

  const sendAnswer = async (text: string) => {
    if (!text.trim()) return;
    setBusy("approve");
    try {
      await api.approvals.answer(companyId, approval.id, text.trim());
      onSettled(approval, "Answered", "done");
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
      setBusy(null);
    }
  };

  const payload = approval.payload as { question?: string; context?: string | null; options?: string[] };
  return (
    <article aria-label="Selected item" className="enter self-start rounded-panel border border-line bg-surface p-5 lg:sticky lg:top-6">
      <div className="flex flex-wrap items-center gap-2 text-small text-ink-3">
        <DepartmentGlyph slug={approval.agent?.department ?? ""} size={14} />
        <span>{approval.agent?.name ?? "An agent"}</span>
        <span aria-hidden>·</span>
        <span>{ago(approval.createdAt)}</span>
        {approval.runId ? (
          <Link href={`/c/${companyId}/work/${approval.runId}`} className="ml-auto text-accent-strong hover:underline">
            Open the run
          </Link>
        ) : null}
      </div>

      {approval.kind === "question" ? (
        <>
          <h2 className="mt-3 font-display text-display-m text-ink">{payload.question ?? approval.summary}</h2>
          {payload.context ? <p className="mt-2 text-body text-ink-2">{payload.context}</p> : null}
          {canDecide ? (
            <div className="mt-5 flex flex-col gap-3">
              {payload.options?.length ? (
                <div className="flex flex-wrap gap-2">
                  {payload.options.map((option) => (
                    <Button key={option} size="sm" onClick={() => void sendAnswer(option)} disabled={!!busy}>
                      {option}
                    </Button>
                  ))}
                </div>
              ) : null}
              <label htmlFor="answer" className="sr-only">
                Your answer
              </label>
              <Textarea id="answer" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Your answer" rows={3} />
              <div>
                <Button variant="primary" busy={busy === "approve"} disabled={!answer.trim()} onClick={() => void sendAnswer(answer)}>
                  Send answer
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <RiskBadge risk={approval.risk} />
            <code className="font-mono text-small text-ink-2">{approval.toolName}</code>
          </div>
          <h2 className="mt-2 font-display text-display-m text-ink">{approval.summary}</h2>
          {approval.expiresAt ? <p className="mt-1 text-small text-ink-3">Expires {ago(approval.expiresAt)}</p> : null}

          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-micro uppercase tracking-[0.06em] text-ink-3">{editing ? "Edit what it will do" : "Exactly what it will do"}</span>
              {canDecide ? (
                <button onClick={() => setEditing((e) => !e)} className="text-small text-accent-strong hover:underline">
                  {editing ? "Discard edits" : "Edit"}
                </button>
              ) : null}
            </div>
            {editing ? (
              <>
                <Textarea aria-label="Edited input (JSON)" value={draft} onChange={(event) => setDraft(event.target.value)} rows={10} className="font-mono text-small" aria-invalid={draftError ? true : undefined} />
                {draftError ? <p role="alert" className="mt-1 text-small text-fail">{draftError}</p> : null}
              </>
            ) : (
              <Payload value={approval.payload} />
            )}
          </div>

          {canDecide ? (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
              {deliberate ? (
                <HoldButton onConfirm={() => void decide("approve")} disabled={!!busy}>
                  {editing ? "Hold to approve with edits" : "Hold to approve"}
                </HoldButton>
              ) : (
                <Button id="approve-focused" variant="primary" busy={busy === "approve"} onClick={() => void decide("approve")}>
                  {editing ? "Approve with edits" : "Approve"}
                </Button>
              )}
              <Button id="deny-focused" variant="danger" busy={busy === "deny"} onClick={() => void decide("deny")}>
                Deny
              </Button>
              <label className="ml-auto flex items-center gap-2 text-small text-ink-2">
                <span>Applies to</span>
                <Select value={scope} onChange={(event) => setScope(event.target.value as typeof scope)} className="h-8 w-auto text-small">
                  <option value="once">This call only</option>
                  <option value="run">This tool, for the rest of the run</option>
                  {isAdmin && !deliberate ? <option value="always">This tool, for this agent, always</option> : null}
                </Select>
              </label>
            </div>
          ) : (
            <p className="mt-5 text-small text-ink-3">You can read the inbox. Members, admins and owners decide.</p>
          )}
        </>
      )}
    </article>
  );
}

/** Tool input as labelled fields when it is flat, raw JSON otherwise. */
function Payload({ value }: { value: Record<string, unknown> }) {
  const entries = Object.entries(value);
  const flat = entries.length > 0 && entries.length <= 8 && entries.every(([, v]) => v === null || ["string", "number", "boolean"].includes(typeof v));
  if (!flat) {
    return <pre className="max-h-80 overflow-auto rounded-control bg-surface-2 p-3 font-mono text-small text-ink">{JSON.stringify(value, null, 2)}</pre>;
  }
  return (
    <dl className="divide-y divide-line rounded-control border border-line">
      {entries.map(([key, v]) => (
        <div key={key} className="grid gap-1 px-3 py-2 sm:grid-cols-[140px_1fr]">
          <dt className="font-mono text-small text-ink-3">{key}</dt>
          <dd className="whitespace-pre-wrap break-words text-small text-ink">{String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}
