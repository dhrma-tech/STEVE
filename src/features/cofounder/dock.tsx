"use client";

import { MessageSquare } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/ui/cn";
import { CofounderPanel } from "./panel";

type Stored = { open: boolean; threadId: string | null };
const storageKey = (companyId: string) => `steve-cofounder:${companyId}`;

function load(companyId: string): Stored {
  try {
    const raw = window.localStorage.getItem(storageKey(companyId));
    const parsed = raw ? (JSON.parse(raw) as Partial<Stored>) : {};
    return { open: parsed.open === true, threadId: typeof parsed.threadId === "string" ? parsed.threadId : null };
  } catch {
    return { open: false, threadId: null };
  }
}

function save(companyId: string, value: Stored) {
  try {
    window.localStorage.setItem(storageKey(companyId), JSON.stringify(value));
  } catch {
    /* private mode or blocked storage: the panel still works, it just does not remember */
  }
}

/**
 * Open state and conversation of the Cofounder panel, remembered per company in this browser so it survives reloads and
 * moving between pages.
 */
export function useCofounderState(companyId: string) {
  const [state, setState] = useState<Stored>({ open: false, threadId: null });
  const loaded = useRef(false);
  useEffect(() => {
    setState(load(companyId));
    loaded.current = true;
  }, [companyId]);
  useEffect(() => {
    if (loaded.current) save(companyId, state);
  }, [companyId, state]);
  const setOpen = useCallback((open: boolean) => setState((s) => ({ ...s, open })), []);
  const toggle = useCallback(() => setState((s) => ({ ...s, open: !s.open })), []);
  const setThread = useCallback((threadId: string | null) => setState((s) => ({ ...s, threadId })), []);
  const openThread = useCallback((threadId: string | null) => setState((s) => ({ open: true, threadId: threadId ?? s.threadId })), []);
  return { ...state, setOpen, toggle, setThread, openThread };
}

type Props = { companyId: string; state: ReturnType<typeof useCofounderState> };

/** The floating button and the panel. Links with `?chat=1` or `?chat=<threadId>` open it, then the param is removed. */
export function CofounderDock({ companyId, state }: Props) {
  const [busy, setBusy] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { openThread } = state;

  useEffect(() => {
    const chat = params.get("chat");
    if (!chat) return;
    openThread(chat === "1" ? null : chat);
    const next = new URLSearchParams(params);
    next.delete("chat");
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  }, [params, pathname, router, openThread]);

  const close = useCallback(() => {
    state.setOpen(false);
    // Hand focus back to the button that opens it, if focus was in the panel.
    window.setTimeout(() => {
      if (document.activeElement === document.body || document.activeElement?.closest("[aria-label='Cofounder']")) toggleRef.current?.focus({ preventScroll: true });
    }, 0);
  }, [state]);

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        onClick={state.toggle}
        data-hidden={state.open}
        aria-expanded={state.open}
        aria-label="Open Cofounder"
        className="cofounder-toggle fixed bottom-[76px] right-4 z-30 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-3.5 text-small font-medium text-paper shadow-float hover:brightness-110 md:bottom-4 md:h-10"
      >
        <span className="relative">
          <MessageSquare size={16} aria-hidden />
          {busy && !state.open ? <span className="live-dot absolute -right-1 -top-1 h-2 w-2 rounded-full bg-accent" aria-hidden /> : null}
        </span>
        <span className={cn("hidden sm:inline")}>Cofounder</span>
      </button>
      <CofounderPanel companyId={companyId} open={state.open} onClose={close} threadId={state.threadId} onThreadChange={state.setThread} onBusyChange={setBusy} />
    </>
  );
}
