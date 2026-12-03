import { z } from "zod";
import { idSchema, isoDateSchema } from "./common";
import { artifactSchema, messageSchema, planSummarySchema, runEventSchema, runSummarySchema } from "./domain";

/**
 * Server-sent event streams.
 *
 * Run stream — `GET /api/orgs/:orgId/runs/:runId/stream`
 *   Each SSE message is `id: <seq>` + `data: RunStreamMessage`. On reconnect the browser sends `Last-Event-ID`
 *   (or pass `?after=<seq>`) and the server replays every event after it: no gaps, no duplicates. Events are strictly
 *   ordered by `seq`. Delegated work runs as child runs with their own streams; `delegate_start` names the child run.
 *   The stream ends with `end` once the run is completed, failed or cancelled.
 *
 * Activity stream — `GET /api/orgs/:orgId/stream`
 *   Company-wide changes for live lists (home, run list, inbox). SSE id is an opaque cursor; reconnect resumes after
 *   it. Changes are coalesced: a client should treat each message as "this object changed, here is its new state".
 *   Comment lines (`: keep-alive`) arrive every 15 s.
 */

export const runStreamMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("connected"), runId: idSchema, lastSeq: z.number().int() }),
  z.object({ type: z.literal("event"), runId: idSchema, seq: z.number().int(), at: isoDateSchema, event: runEventSchema }),
  z.object({ type: z.literal("end"), runId: idSchema, status: z.string() })
]);
export type RunStreamMessage = z.infer<typeof runStreamMessageSchema>;

export const activityMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("connected"), cursor: z.string() }),
  z.object({ type: z.literal("run"), run: runSummarySchema }),
  z.object({ type: z.literal("artifact"), artifact: artifactSchema }),
  z.object({ type: z.literal("plan"), plan: planSummarySchema }),
  /** Something in the inbox changed (an approval or question was created or decided); refetch counts. */
  z.object({ type: z.literal("inbox"), pendingApprovals: z.number().int(), pendingQuestions: z.number().int() })
]);
export type ActivityMessage = z.infer<typeof activityMessageSchema>;

/**
 * Conversation reply stream — the response body of `POST /api/orgs/:orgId/conversations/:threadId/messages`.
 * Order: `user_message`, any number of `delta`, then `message` (the stored reply) or `error`, then `end`.
 */
export const conversationStreamMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("user_message"), message: messageSchema }),
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({ type: z.literal("message"), message: messageSchema }),
  z.object({ type: z.literal("error"), code: z.string(), message: z.string() }),
  z.object({ type: z.literal("end") })
]);
export type ConversationStreamMessage = z.infer<typeof conversationStreamMessageSchema>;
