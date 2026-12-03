/**
 * Server-sent events with the same behaviour everywhere: an `id:` per message (so the browser resumes with
 * Last-Event-ID), a keep-alive comment every 15 s, and a loop that sleeps until woken or polled.
 */

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no"
} as const;

const HEARTBEAT_MS = 15_000;

export function sseMessage(payload: unknown, id?: string | number): string {
  return `${id !== undefined ? `id: ${id}\n` : ""}data: ${JSON.stringify(payload)}\n\n`;
}

export type SseLoop = {
  /** Send one message. */
  send: (payload: unknown, id?: string | number) => void;
  /** End the stream. */
  close: () => void;
  isClosed: () => boolean;
};

/**
 * Build a streaming Response. `tick` runs in a loop: it sends what is new and returns "more" to run again at once,
 * "idle" to sleep until `wake` is called or `pollMs` passes, or "done" to end the stream.
 */
export function sseStream(options: {
  request: Request;
  start: (loop: SseLoop) => void | Promise<void>;
  tick: (loop: SseLoop) => Promise<"more" | "idle" | "done">;
  subscribe?: (wake: () => void) => () => void;
  pollMs?: number;
}): Response {
  const encoder = new TextEncoder();
  const pollMs = options.pollMs ?? 500;
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  let wake: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let lastWrite = Date.now();
      const loop: SseLoop = {
        send: (payload, id) => {
          if (closed) return;
          controller.enqueue(encoder.encode(sseMessage(payload, id)));
          lastWrite = Date.now();
        },
        close: () => {
          if (closed) return;
          closed = true;
          unsubscribe?.();
          wake?.();
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        },
        isClosed: () => closed
      };
      options.request.signal.addEventListener("abort", loop.close);
      unsubscribe = options.subscribe?.(() => wake?.()) ?? null;

      void (async () => {
        await options.start(loop);
        while (!closed) {
          const result = await options.tick(loop);
          if (result === "done") return loop.close();
          if (result === "more") continue;
          if (Date.now() - lastWrite > HEARTBEAT_MS) {
            controller.enqueue(encoder.encode(": keep-alive\n\n"));
            lastWrite = Date.now();
          }
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, pollMs);
            wake = () => {
              clearTimeout(timer);
              resolve();
            };
          });
          wake = null;
        }
      })().catch(() => loop.close());
    },
    cancel() {
      closed = true;
      unsubscribe?.();
    }
  });
  return new Response(stream, { headers: SSE_HEADERS });
}

/** The resume point a client sent: Last-Event-ID header, or `?after=`. */
export function resumeCursor(request: Request): string | null {
  return request.headers.get("last-event-id") ?? new URL(request.url).searchParams.get("after");
}
