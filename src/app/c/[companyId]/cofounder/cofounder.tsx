"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Message } from "@/contracts/domain";
import { useCompanyId } from "@/features/page";
import { api, errorMessage } from "@/lib/client/api";
import { ago } from "@/lib/client/format";
import { keys, useMessages, useThreads } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { cn } from "@/ui/cn";
import { ErrorNote } from "@/ui/empty";
import { Markdown } from "@/ui/markdown";
import { ListSkeleton } from "@/ui/skeleton";
import { toast } from "@/ui/toast";

/** Conversations with the cofounder agent. It can answer from the company's context and start work for you. */
export function Cofounder({ threadId }: { threadId: string | null }) {
  const companyId = useCompanyId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const threads = useThreads(companyId);
  const [creating, setCreating] = useState(false);

  const newThread = async (firstMessage?: string) => {
    setCreating(true);
    try {
      const thread = await api.conversations.create(companyId);
      await queryClient.invalidateQueries({ queryKey: keys.threads(companyId) });
      router.push(`/c/${companyId}/cofounder/${thread.id}${firstMessage ? `?q=${encodeURIComponent(firstMessage)}` : ""}`);
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="grid min-h-[calc(100dvh-48px)] md:h-dvh md:min-h-0 md:grid-cols-[260px_1fr]">
      <aside className={cn("flex-col border-r border-line md:flex", threadId ? "hidden" : "flex")}>
        <div className="flex items-center justify-between px-4 pb-2 pt-6">
          <h1 className="font-display text-display-m text-ink">Cofounder</h1>
          <Button size="sm" variant="ghost" busy={creating} onClick={() => newThread()} aria-label="New conversation">
            <Plus size={15} aria-hidden /> New
          </Button>
        </div>
        <nav aria-label="Conversations" className="flex-1 overflow-y-auto px-2 pb-4">
          {threads.isLoading ? <ListSkeleton rows={4} label="Loading conversations" /> : null}
          {threads.data?.length === 0 ? <p className="px-2 py-4 text-small text-ink-3">No conversations yet.</p> : null}
          {threads.data?.map((thread) => (
            <Link
              key={thread.id}
              href={`/c/${companyId}/cofounder/${thread.id}`}
              aria-current={thread.id === threadId ? "page" : undefined}
              className={cn("block rounded-control px-2 py-2", thread.id === threadId ? "bg-surface shadow-[inset_0_0_0_1px_var(--line)]" : "hover:bg-surface-2")}
            >
              <span className="block truncate text-small text-ink">{thread.title}</span>
              <span className="block text-micro text-ink-3">{ago(thread.lastMessageAt ?? thread.createdAt)}</span>
            </Link>
          ))}
        </nav>
      </aside>
      <section className={cn("min-w-0 flex-col md:flex", threadId ? "flex" : "hidden")}>
        {threadId ? <Thread key={threadId} threadId={threadId} companyId={companyId} /> : <Welcome onStart={newThread} busy={creating} />}
      </section>
      {!threadId ? (
        <div className="px-4 pb-8 md:hidden">
          <Welcome onStart={newThread} busy={creating} />
        </div>
      ) : null}
    </div>
  );
}

const STARTERS = ["What should we focus on this week?", "Where is the business plan weakest?", "Summarise what the team did today"];

function Welcome({ onStart, busy }: { onStart: (text?: string) => void; busy: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-10">
      <p className="font-display text-display-m text-ink">Think it through with your cofounder.</p>
      <p className="mt-2 text-body text-ink-2">It knows the company, the plan and what the departments are doing. Ask it to start work and it hands it to the right department.</p>
      <ul className="mt-6 flex flex-col divide-y divide-line border-y border-line">
        {STARTERS.map((starter) => (
          <li key={starter}>
            <button disabled={busy} onClick={() => onStart(starter)} className="flex min-h-11 w-full items-center py-2 text-left text-body text-ink hover:underline hover:underline-offset-2">
              {starter}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Thread({ threadId, companyId }: { threadId: string; companyId: string }) {
  const queryClient = useQueryClient();
  const messages = useMessages(companyId, threadId);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<{ user: string; reply: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  const send = async (text: string) => {
    const body = text.trim();
    if (!body || pending) return;
    setDraft("");
    setError(null);
    setPending({ user: body, reply: "" });
    try {
      await api.conversations.send(companyId, threadId, body, (message) => {
        if (message.type === "delta") setPending((p) => (p ? { ...p, reply: p.reply + message.text } : p));
        else if (message.type === "error") setError(message.message);
      });
      await queryClient.invalidateQueries({ queryKey: keys.messages(companyId, threadId) });
      void queryClient.invalidateQueries({ queryKey: keys.threads(companyId) });
    } catch (err) {
      setError(errorMessage(err));
      setDraft(body);
    } finally {
      setPending(null);
    }
  };

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q && !sentInitial.current && messages.data && messages.data.length === 0) {
      sentInitial.current = true;
      window.history.replaceState(null, "", window.location.pathname);
      void send(q);
    }
  }, [messages.data]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.data, pending?.reply]);

  return (
    <>
      <div className="flex h-12 items-center gap-2 border-b border-line px-4 md:hidden">
        <Link href={`/c/${companyId}/cofounder`} className="text-small text-ink-3">
          ← Conversations
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto" aria-live="polite">
        <div className="mx-auto flex max-w-[720px] flex-col gap-6 px-4 py-8">
          {messages.error ? <ErrorNote message={errorMessage(messages.error)} onRetry={() => void messages.refetch()} /> : null}
          {messages.isLoading ? <ListSkeleton rows={3} label="Loading messages" /> : null}
          {messages.data?.length === 0 && !pending ? <p className="text-body text-ink-3">Start with what is on your mind.</p> : null}
          {messages.data?.map((message) => (
            <Bubble key={message.id} message={message} companyId={companyId} />
          ))}
          {pending ? (
            <>
              <Bubble message={{ sender: "user", body: pending.user }} companyId={companyId} />
              <Bubble message={{ sender: "assistant", body: pending.reply, streaming: true }} companyId={companyId} />
            </>
          ) : null}
          {error ? <ErrorNote title="The reply failed" message={error} /> : null}
          <div ref={bottom} />
        </div>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(draft);
        }}
        className="border-t border-line bg-paper px-4 py-3"
      >
        <div className="mx-auto flex max-w-[720px] items-end gap-2 rounded-panel border border-field/50 bg-surface px-3 py-2 focus-within:border-accent">
          <label htmlFor="cofounder-input" className="sr-only">
            Message
          </label>
          <textarea
            id="cofounder-input"
            rows={1}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send(draft);
              }
            }}
            placeholder="Message your cofounder"
            className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-1.5 text-body text-ink placeholder:text-ink-3 focus:outline-none [field-sizing:content]"
          />
          <Button type="submit" variant="primary" size="sm" disabled={!draft.trim() || !!pending} aria-label="Send">
            <ArrowUp size={15} aria-hidden />
          </Button>
        </div>
      </form>
    </>
  );
}

function Bubble({ message, companyId }: { message: Pick<Message, "sender" | "body"> & Partial<Pick<Message, "senderName" | "runId" | "status">> & { streaming?: boolean }; companyId: string }) {
  if (message.sender === "user") {
    return (
      <div className="enter ml-auto max-w-[85%] rounded-panel bg-surface-2 px-4 py-2.5 text-body text-ink">
        <p className="whitespace-pre-wrap">{message.body}</p>
      </div>
    );
  }
  return (
    <div className="enter">
      <p className="mb-1 text-micro uppercase tracking-[0.06em] text-ink-3">{message.senderName ?? "Cofounder"}</p>
      {message.body ? (
        <div className={message.streaming ? "stream-caret" : undefined}>
          <Markdown>{message.body}</Markdown>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-small text-ink-3">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> Thinking…
        </p>
      )}
      {message.runId ? (
        <Link href={`/c/${companyId}/work/${message.runId}`} className="mt-2 inline-block text-small text-accent-strong hover:underline">
          Started work: open the run
        </Link>
      ) : null}
    </div>
  );
}
