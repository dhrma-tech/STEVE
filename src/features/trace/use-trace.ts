"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { StoredRunEvent } from "@/contracts/domain";
import { api } from "@/lib/client/api";
import { keys } from "@/lib/client/queries";

export type Connection = "connecting" | "live" | "reconnecting" | "ended";

/**
 * A run's event log, live. The stream replays from the start and then tails; events are kept in seq order and
 * duplicates (after a reconnect) are dropped. The run summary is refetched on status changes and at the end.
 */
export function useRunTrace(companyId: string, runId: string) {
  const queryClient = useQueryClient();
  const [events, setEvents] = useState<StoredRunEvent[]>([]);
  const [connection, setConnection] = useState<Connection>("connecting");
  const lastSeq = useRef(0);
  const buffer = useRef<StoredRunEvent[]>([]);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    lastSeq.current = 0;
    buffer.current = [];
    setEvents([]);
    setConnection("connecting");
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let ended = false;

    // Batch deltas into one render per frame: a fast stream would otherwise render per token.
    const flush = () => {
      frame.current = null;
      const batch = buffer.current;
      buffer.current = [];
      if (batch.length) setEvents((current) => current.concat(batch));
    };
    const refreshRun = () => void queryClient.invalidateQueries({ queryKey: keys.run(companyId, runId) });

    const unsubscribe = api.runs.stream(
      companyId,
      runId,
      (message) => {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        if (message.type === "connected") setConnection("live");
        else if (message.type === "event") {
          if (message.seq <= lastSeq.current) return;
          lastSeq.current = message.seq;
          buffer.current.push({ seq: message.seq, at: message.at, event: message.event });
          if (frame.current === null) frame.current = requestAnimationFrame(flush);
          if (["status", "done", "error", "artifact", "approval_required", "delegate_done"].includes(message.event.type)) refreshRun();
        } else if (message.type === "end") {
          ended = true;
          setConnection("ended");
          refreshRun();
          unsubscribe();
        }
      },
      () => {
        if (ended) return;
        // EventSource retries by itself; only say so if it takes more than a moment.
        if (!reconnectTimer) reconnectTimer = setTimeout(() => setConnection("reconnecting"), 3000);
      }
    );
    return () => {
      unsubscribe();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [companyId, runId, queryClient]);

  return { events, connection };
}
