/** Everything a run reports while it works. Stored in the run's event log and streamed to the UI. */
export type AgentEvent =
  | { type: "text_delta"; delta: string }
  | { type: "tool_call"; tool: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool: string; output: string; success: boolean }
  | {
      type: "approval_required";
      tool: string;
      input: unknown;
      approvalId: string;
      /** Risk class of the call (see policy/risk.ts). */
      risk?: string;
      /** One-line description of what will happen, safe to show in an approval card. */
      summary?: string;
      /** Why the policy is asking. */
      reason?: string;
    }
  | {
      type: "delegate_start";
      childAgentSlug: string;
      childSessionId: string;
      childRunId?: string;
      /** delegation (handed work) or consult (asked a read-only question). */
      kind?: string;
      objective?: string;
    }
  | {
      type: "delegate_done";
      childAgentSlug: string;
      output: string;
      childSessionId?: string;
      /** Handoff status: done | blocked | failed | needs_input (or failed/cancelled when the child did not finish). */
      status?: string;
      summary?: string;
      costCents?: number;
    }
  | { type: "question_asked"; approvalId: string; question: string; context?: string | null; options?: string[] }
  | { type: "question_answered"; approvalId: string; answer: string | null; status: string }
  | { type: "limit_reached"; limit: string; message: string }
  | {
      type: "model_usage";
      /** The model that answered; differs from requestedModelId after an outage or refusal fallback. */
      modelId: string;
      requestedModelId: string;
      tier: string | null;
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      costCents: number;
      /** Tools the model called in this turn (the turn's cost is shared among them). */
      toolCalls: string[];
      latencyMs: number;
    }
  | {
      /** Content a tool returned looks like instructions aimed at the agent (prompt injection). */
      type: "injection_suspected";
      tool: string;
      excerpt: string;
    }
  | {
      /** The run changed status (queued → running → waiting → finished). waitingFor says what a waiting run needs. */
      type: "status";
      status: string;
      waitingFor: "approval" | "input" | "children" | null;
      reason?: string | null;
    }
  | {
      /** The run produced a reviewable output (see src/lib/artifacts). */
      type: "artifact";
      artifactId: string;
      kind: "document" | "file" | "report" | "link" | "pr" | "deployment" | "post" | "email" | "record" | "task";
      title: string;
    }
  | { type: "done"; output: string }
  | { type: "error"; message: string };

export type AgentEventType = AgentEvent["type"];

/** Events that end a run's stream. */
export function isTerminalEvent(event: { type: string }): boolean {
  return event.type === "done" || event.type === "error";
}

/** Events a person watching an ancestor run needs to see even though a delegated agent raised them. */
export function isForwardedEvent(event: { type: string }): boolean {
  return event.type === "approval_required" || event.type === "limit_reached" || event.type === "question_asked";
}
