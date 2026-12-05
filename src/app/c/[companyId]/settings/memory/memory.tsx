"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Memory, MemoryScopeOption } from "@/contracts/domain";
import { Page, PageHeader, Section, useCompanyId } from "@/features/page";
import { useRole } from "@/features/role";
import { api, errorMessage } from "@/lib/client/api";
import { ago, plural } from "@/lib/client/format";
import { keys, useMemory } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { DialogClose, DialogContent, DialogRoot } from "@/ui/dialog";
import { Empty, ErrorNote } from "@/ui/empty";
import { Field, Input, Select, Textarea } from "@/ui/field";
import { Skeleton } from "@/ui/skeleton";
import { Badge } from "@/ui/state";
import { Segmented } from "@/ui/tabs";
import { toast } from "@/ui/toast";

export function MemoryView() {
  const companyId = useCompanyId();
  const memory = useMemory(companyId);
  const { canAct } = useRole(companyId);
  const [view, setView] = useState<"review" | "active">("review");
  const [query, setQuery] = useState("");
  const data = memory.data;
  const proposed = useMemo(() => data?.memories.filter((m) => m.status === "proposed") ?? [], [data]);
  const active = useMemo(() => data?.memories.filter((m) => m.status === "active") ?? [], [data]);
  const shown = (view === "review" ? proposed : active).filter((m) => {
    const q = query.trim().toLowerCase();
    return !q || m.key.toLowerCase().includes(q) || m.value.toLowerCase().includes(q) || m.scopeLabel.toLowerCase().includes(q);
  });

  return (
    <Page width="reading">
      <Link href={`/c/${companyId}/settings`} className="inline-flex items-center gap-1 text-small text-ink-3 hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> Settings
      </Link>
      <PageHeader
        className="mt-3"
        title="Memory"
        description="What the team knows. Agents read the facts in use at the start of every run; facts they learn from their work wait here until you accept them."
      />
      {memory.error ? (
        <div className="mt-6">
          <ErrorNote message={errorMessage(memory.error)} onRetry={() => void memory.refetch()} />
        </div>
      ) : null}
      {!data && !memory.error ? <Skeleton className="mt-8 h-80 w-full" /> : null}
      {data ? (
        <>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <Segmented
              label="Show"
              value={view}
              onChange={setView}
              options={[
                { value: "review", label: `To check (${proposed.length})` },
                { value: "active", label: `In use (${active.length})` }
              ]}
            />
            <Input aria-label="Search memory" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full sm:w-56" />
          </div>
          {shown.length === 0 ? (
            <Empty title={view === "review" ? "Nothing to check." : query ? "No match." : "The team knows nothing yet."}>
              {view === "review"
                ? "When a run reports something it learned, it appears here for you to accept or reject."
                : "Teach a fact below, or accept what agents learn from their runs."}
            </Empty>
          ) : (
            <ul className="mt-4">
              {shown.map((item) => (
                <MemoryRow key={item.id} companyId={companyId} memory={item} editable={canAct} />
              ))}
            </ul>
          )}
          {canAct ? <TeachForm companyId={companyId} scopes={data.scopes} /> : null}
        </>
      ) : null}
    </Page>
  );
}

function useRefresh(companyId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: keys.memory(companyId) });
    void queryClient.invalidateQueries({ queryKey: keys.overview(companyId) });
  };
}

function MemoryRow({ companyId, memory, editable }: { companyId: string; memory: Memory; editable: boolean }) {
  const refresh = useRefresh(companyId);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(memory.value);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const proposed = memory.status === "proposed";

  const run = async (kind: string, action: () => Promise<unknown>, message: string) => {
    setBusy(kind);
    try {
      await action();
      toast(message);
      refresh();
      setEditing(false);
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="border-b border-line py-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-mono text-small text-ink">{memory.key}</span>
        <Badge>{memory.scopeLabel}</Badge>
        {memory.confidence != null ? <span className="text-micro text-ink-3">confidence {Math.round(memory.confidence * 100)}%</span> : null}
      </div>
      {editing ? (
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run("save", () => api.memory.update(companyId, memory.id, { value }), "Saved. The old value is kept in its history.");
          }}
        >
          <Field label="Value">{(props) => <Textarea {...props} rows={3} value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" busy={busy === "save"} disabled={!value.trim() || value === memory.value}>
              Save
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => (setEditing(false), setValue(memory.value))}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-1.5 whitespace-pre-wrap text-body text-ink-2">{memory.value}</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-small text-ink-3">
        <span>
          {memory.sourceRunId ? (
            <>
              Learned from{" "}
              <Link className="text-accent-strong underline underline-offset-2" href={`/c/${companyId}/work/${memory.sourceRunId}`}>
                a run
              </Link>
            </>
          ) : memory.source === "founder" ? (
            "Taught by you"
          ) : (
            "Saved by an agent"
          )}{" "}
          · {ago(memory.updatedAt)}
          {memory.history.length ? ` · ${plural(memory.history.length, "earlier version")}` : ""}
        </span>
        {editable && !editing ? (
          <span className="ml-auto flex flex-wrap gap-2">
            {proposed ? (
              <Button size="sm" variant="primary" busy={busy === "accept"} onClick={() => void run("accept", () => api.memory.update(companyId, memory.id, { approve: true }), "Accepted. Agents use it from their next run.")}>
                Accept
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>
              {proposed ? "Reject" : "Forget"}
            </Button>
          </span>
        ) : null}
      </div>
      <DialogRoot open={confirm} onOpenChange={setConfirm}>
        <DialogContent title={proposed ? "Reject this fact?" : "Forget this fact?"} description="Agents will not see it in later runs. This cannot be undone.">
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost">Keep it</Button>
            </DialogClose>
            <Button
              variant="danger"
              busy={busy === "delete"}
              onClick={async () => {
                await run("delete", () => api.memory.remove(companyId, memory.id), proposed ? "Rejected." : "Forgotten.");
                setConfirm(false);
              }}
            >
              {proposed ? "Reject" : "Forget"}
            </Button>
          </div>
        </DialogContent>
      </DialogRoot>
    </li>
  );
}

function TeachForm({ companyId, scopes }: { companyId: string; scopes: MemoryScopeOption[] }) {
  const refresh = useRefresh(companyId);
  const [scope, setScope] = useState("org");
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Section title="Teach the team">
      <form
        className="flex flex-col gap-4 py-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            const result = await api.memory.create(companyId, { scope, key, value });
            toast(result.replaced ? "Updated. The old value is kept in its history." : "Saved. Agents use it from their next run.");
            setKey("");
            setValue("");
            refresh();
          } catch (error) {
            toast(errorMessage(error), { tone: "error" });
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Who should know">
            {(props) => (
              <Select {...props} value={scope} onChange={(e) => setScope(e.target.value)}>
                {scopes.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Name" hint="A short label, like pricing or tone of voice.">
            {(props) => <Input {...props} value={key} maxLength={120} onChange={(e) => setKey(e.target.value)} />}
          </Field>
        </div>
        <Field label="Fact">{(props) => <Textarea {...props} rows={3} maxLength={2000} value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
        <div>
          <Button type="submit" variant="primary" busy={busy} disabled={!key.trim() || !value.trim()}>
            Save fact
          </Button>
        </div>
      </form>
    </Section>
  );
}
