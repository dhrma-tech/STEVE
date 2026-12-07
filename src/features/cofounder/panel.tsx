"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Check, ChevronDown, Eye, EyeOff, Play, Plus, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Message, Thread } from "@/contracts/domain";
import { api, errorMessage } from "@/lib/client/api";
import { ago } from "@/lib/client/format";
import { keys, useMessages, useThreads } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { cn } from "@/ui/cn";
import { ErrorNote } from "@/ui/empty";
import { IconButton } from "@/ui/icon-button";
import { Markdown } from "@/ui/markdown";
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSeparator, MenuTrigger } from "@/ui/menu";
import { ListSkeleton } from "@/ui/skeleton";
import { startersFor, useCurrentPage } from "./page-context";

type Props = {
  companyId: string;
  open: boolean;
  onClose: () => void;
  threadId: string | null;
  onThreadChange: (threadId: string | null) => void;
  onBusyChange: (busy: boolean) => void;
};

/**
 * Cofounder, on every page: a floating panel on the right that keeps its conversation while the founder moves between
 * screens, sends the screen they are on with each message, turns suggested commands into buttons, and links screens.
 */
export function CofounderPanel({ companyId, open, onClose, threadId, onThreadChange, onBusyChange }: Props) {
  const queryClient = useQueryClient();
  const threads = useThreads(companyId);
  const { page, label } = useCurrentPage(companyId);
  const [withPage, setWithPage] = useState(true);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<{ user: string; reply: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const panel = useRef<HTMLElement>(null);
  const menuOpen = useRef(false);
  const pathname = usePathname();

  useEffect(() => onBusyChange(!!pending), [pending, onBusyChange]);

  // Opening puts the cursor in the box (after the slide starts, so the browser does not jump-scroll).
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => input.current?.focus({ preventScroll: true }), 60);
    return () => window.clearTimeout(id);
  }, [open]);

  // Escape closes it when focus is in the panel or nowhere in particular (a disabled Send button drops focus to the
  // body), never while one of its menus is open or while the person is working elsewhere on the page.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || menuOpen.current) return;
      const focus = document.activeElement;
      if (focus && focus !== document.body && !panel.current?.contains(focus)) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // On a phone the panel covers the page: following a link closes it so the page shows.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (open && window.matchMedia("(max-width: 47.99rem)").matches) onClose();
  }, [pathname, open, onClose]);

  // A stored thread that no longer exists (archived, another browser) falls back to a fresh start. Only on a settled
  // list: a thread created a moment ago may not be in it yet.
  useEffect(() => {
    if (pending || threads.isFetching || !threadId || !threads.data) return;
    if (!threads.data.some((t) => t.id === threadId)) onThreadChange(null);
  }, [threadId, threads.data, threads.isFetching, pending, onThreadChange]);

  const send = useCallback(
    async (text: string) => {
      const body = text.trim();
      if (!body || pending) return;
      setDraft("");
      setError(null);
      setPending({ user: body, reply: "" });
      try {
        let id = threadId;
        if (!id) {
          const thread = await api.conversations.create(companyId);
          id = thread.id;
          queryClient.setQueryData<Thread[]>(keys.threads(companyId), (old) => [thread, ...(old ?? []).filter((t) => t.id !== thread.id)]);
          onThreadChange(id);
        }
        await api.conversations.send(
          companyId,
          id,
          body,
          (message) => {
            if (message.type === "delta") setPending((p) => (p ? { ...p, reply: p.reply + message.text } : p));
            else if (message.type === "error") setError(message.message);
          },
          withPage ? page : undefined
        );
        await queryClient.invalidateQueries({ queryKey: keys.messages(companyId, id) });
        void queryClient.invalidateQueries({ queryKey: keys.threads(companyId) });
        // Commands start work: lists elsewhere should show it.
        if (body.startsWith("/")) {
          void queryClient.invalidateQueries({ queryKey: ["runs", companyId] });
          void queryClient.invalidateQueries({ queryKey: keys.plans(companyId) });
          void queryClient.invalidateQueries({ queryKey: keys.overview(companyId) });
        }
      } catch (err) {
        setError(errorMessage(err));
        setDraft(body);
      } finally {
        setPending(null);
      }
    },
    [companyId, threadId, pending, withPage, page, queryClient, onThreadChange]
  );

  const current = threads.data?.find((t) => t.id === threadId);

  return (
    <aside
      ref={panel}
      aria-label="Cofounder"
      data-state={open ? "open" : "closed"}
      inert={!open}
      className="cofounder-panel fixed inset-0 z-40 flex flex-col bg-paper md:inset-auto md:bottom-2 md:right-2 md:top-2 md:w-[400px] md:rounded-panel md:border md:border-line md:bg-paper/95 md:shadow-float md:backdrop-blur-xl"
    >
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line pl-4 pr-2">
        <h2 className="font-display text-title text-ink">Cofounder</h2>
        <MenuRoot onOpenChange={(value) => (menuOpen.current = value)}>
          <MenuTrigger asChild>
            <button
              aria-label={`Conversations (current: ${current?.title ?? "new conversation"})`}
              className="ml-1 flex h-8 min-w-0 flex-1 items-center gap-1 rounded-control px-2 text-left text-small text-ink-3 hover:bg-surface-2 hover:text-ink-2"
            >
              <span className="truncate">{current?.title ?? "New conversation"}</span>
              <ChevronDown size={13} aria-hidden className="shrink-0" />
            </button>
          </MenuTrigger>
          <MenuContent align="start">
            <MenuItem onSelect={() => onThreadChange(null)}>
              <Plus size={14} aria-hidden /> New conversation
            </MenuItem>
            {threads.data?.length ? (
              <>
                <MenuSeparator />
                <MenuLabel>Recent</MenuLabel>
                {threads.data.slice(0, 12).map((thread) => (
                  <MenuItem key={thread.id} onSelect={() => onThreadChange(thread.id)}>
                    <span className="min-w-0 flex-1 truncate">{thread.title}</span>
                    {thread.id === threadId ? <Check size={14} aria-label="Current" /> : <span className="text-micro text-ink-3">{ago(thread.lastMessageAt ?? thread.createdAt)}</span>}
                  </MenuItem>
                ))}
              </>
            ) : null}
          </MenuContent>
        </MenuRoot>
        <IconButton label="New conversation" onClick={() => onThreadChange(null)}>
          <Plus size={16} aria-hidden />
        </IconButton>
        <IconButton label="Close" onClick={onClose}>
          <X size={16} aria-hidden />
        </IconButton>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
        <div className="flex flex-col gap-5 px-4 py-5">
          {threadId ? (
            <Conversation companyId={companyId} threadId={threadId} pending={pending} onRun={(command) => void send(command)} busy={!!pending} />
          ) : pending ? (
            <>
              <Bubble message={{ sender: "user", body: pending.user }} companyId={companyId} />
              <Bubble message={{ sender: "assistant", body: pending.reply, streaming: true }} companyId={companyId} />
            </>
          ) : (
            <Welcome starters={startersFor(page.kind)} onPick={(text) => void send(text)} />
          )}
          {error ? <ErrorNote title="The reply failed" message={error} /> : null}
        </div>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(draft);
        }}
        className="shrink-0 border-t border-line px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2"
      >
        <div className="mb-2 flex items-center gap-1.5 text-micro text-ink-3">
          <button
            type="button"
            onClick={() => setWithPage((v) => !v)}
            aria-pressed={withPage}
            className={cn(
              "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 transition-colors duration-150",
              withPage ? "border-line bg-surface text-ink-2" : "border-dashed border-line text-ink-3 line-through"
            )}
            title={withPage ? "Cofounder sees this page. Click to leave it out." : "This page is left out. Click to include it."}
          >
            {withPage ? <Eye size={12} aria-hidden className="shrink-0" /> : <EyeOff size={12} aria-hidden className="shrink-0" />}
            <span className="truncate">{label}</span>
          </button>
        </div>
        <div className="flex items-end gap-2 rounded-panel border border-field/50 bg-surface px-3 py-2 focus-within:border-accent">
          <label htmlFor="cofounder-input" className="sr-only">
            Message your cofounder
          </label>
          <textarea
            ref={input}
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
            placeholder={withPage ? "Ask about this page, or anything" : "Message your cofounder"}
            className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-1.5 text-body text-ink placeholder:text-ink-3 focus:outline-none [field-sizing:content]"
          />
          <Button type="submit" variant="primary" size="sm" disabled={!draft.trim() || !!pending} aria-label="Send">
            <ArrowUp size={15} aria-hidden />
          </Button>
        </div>
      </form>
    </aside>
  );
}

function Welcome({ starters, onPick }: { starters: string[]; onPick: (text: string) => void }) {
  return (
    <div className="enter">
      <p className="font-display text-display-m leading-tight text-ink">Think it through with your cofounder.</p>
      <p className="mt-2 text-small text-ink-2">It sees the page you are on and knows the company, the plans and what the departments are doing. Ask it to start work and it gives you a button to run it.</p>
      <ul className="mt-5 flex flex-col divide-y divide-line border-y border-line">
        {starters.map((starter) => (
          <li key={starter}>
            <button onClick={() => onPick(starter)} className="flex min-h-10 w-full items-center py-2 text-left text-small text-ink hover:underline hover:underline-offset-2">
              {starter}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Conversation({ companyId, threadId, pending, onRun, busy }: { companyId: string; threadId: string; pending: { user: string; reply: string } | null; onRun: (command: string) => void; busy: boolean }) {
  const messages = useMessages(companyId, threadId);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.data, pending?.reply]);
  return (
    <>
      {messages.error ? <ErrorNote message={errorMessage(messages.error)} onRetry={() => void messages.refetch()} /> : null}
      {messages.isLoading ? <ListSkeleton rows={3} label="Loading messages" /> : null}
      {messages.data?.map((message) => (
        <Bubble key={message.id} message={message} companyId={companyId} onRun={onRun} busy={busy} />
      ))}
      {pending ? (
        <>
          <Bubble message={{ sender: "user", body: pending.user }} companyId={companyId} />
          <Bubble message={{ sender: "assistant", body: pending.reply, streaming: true }} companyId={companyId} />
        </>
      ) : null}
      <div ref={bottom} />
    </>
  );
}

/** `/run …` and `/goal …` commands the reply suggests, in backticks. */
function commandsIn(body: string): string[] {
  return [...new Set([...body.matchAll(/`(\/(?:run|goal)\s[^`\n]{3,})`/g)].map((m) => m[1]!.trim()))].slice(0, 3);
}

type BubbleMessage = Pick<Message, "sender" | "body"> & Partial<Pick<Message, "senderName" | "runId" | "planId" | "status">> & { streaming?: boolean };

function Bubble({ message, companyId, onRun, busy }: { message: BubbleMessage; companyId: string; onRun?: (command: string) => void; busy?: boolean }) {
  if (message.sender === "user") {
    return (
      <div className="enter ml-auto max-w-[88%] rounded-panel bg-surface-2 px-3.5 py-2 text-small text-ink">
        <p className="whitespace-pre-wrap">{message.body}</p>
      </div>
    );
  }
  const commands = !message.streaming && onRun ? commandsIn(message.body) : [];
  return (
    <div className="enter text-small">
      <p className="mb-1 text-micro uppercase tracking-[0.06em] text-ink-3">{message.senderName ?? "Cofounder"}</p>
      {message.body ? (
        <div className={message.streaming ? "stream-caret" : undefined}>
          <Markdown className="text-small">{message.body}</Markdown>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-small text-ink-3">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> Thinking…
        </p>
      )}
      {commands.length ? (
        <div className="mt-2 flex flex-col gap-1.5">
          {commands.map((command) => (
            <button
              key={command}
              disabled={busy}
              onClick={() => onRun?.(command)}
              className="group flex items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-1.5 text-left transition-colors duration-150 hover:border-field/60 disabled:opacity-50"
            >
              <Play size={12} aria-hidden className="shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate font-mono text-micro text-ink-2 group-hover:text-ink">{command}</span>
              <span className="text-micro font-medium text-accent-strong">{command.startsWith("/goal") ? "Plan it" : "Start"}</span>
            </button>
          ))}
        </div>
      ) : null}
      {message.runId ? (
        <Link href={`/c/${companyId}/work/${message.runId}`} className="mt-2 inline-block text-small text-accent-strong hover:underline">
          Started work: open the run
        </Link>
      ) : null}
      {message.planId ? (
        <Link href={`/c/${companyId}/plans/${message.planId}`} className="mt-2 inline-block text-small text-accent-strong hover:underline">
          Open the plan
        </Link>
      ) : null}
    </div>
  );
}
