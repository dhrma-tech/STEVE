import type { RunEventPayload, StoredRunEvent } from "@/contracts/domain";

/** The trace as the founder reads it: text blocks, tool calls paired with results, handoffs, decisions, costs. */
export type TraceItem =
  | { kind: "text"; key: string; at: string; text: string; open: boolean }
  | { kind: "tool"; key: string; at: string; tool: string; input: Record<string, unknown>; output: string | null; success: boolean | null }
  | { kind: "approval"; key: string; at: string; tool: string; approvalId: string; risk?: string; summary?: string; reason?: string }
  | { kind: "delegate"; key: string; at: string; agentSlug: string; childRunId?: string; objective?: string; done: null | { status?: string; summary?: string; costCents?: number } }
  | { kind: "question"; key: string; at: string; approvalId: string; question: string; options?: string[]; answer: string | null; answered: boolean }
  | { kind: "usage"; key: string; at: string; model: string; tokensIn: number; tokensOut: number; costCents: number; latencyMs: number }
  | { kind: "status"; key: string; at: string; status: string; reason?: string | null }
  | { kind: "artifact"; key: string; at: string; artifactId: string; title: string; artifactKind: string }
  | { kind: "notice"; key: string; at: string; tone: "warn" | "fail" | "done"; title: string; body: string };

export type TraceFilter = "all" | "text" | "tools" | "handoffs" | "decisions" | "cost" | "problems";

export const FILTERS: Array<{ value: TraceFilter; label: string }> = [
  { value: "all", label: "Everything" },
  { value: "text", label: "Thinking" },
  { value: "tools", label: "Tools" },
  { value: "handoffs", label: "Handoffs" },
  { value: "decisions", label: "Decisions" },
  { value: "cost", label: "Cost" },
  { value: "problems", label: "Problems" }
];

export function matches(item: TraceItem, filter: TraceFilter): boolean {
  switch (filter) {
    case "all":
      return item.kind !== "usage";
    case "text":
      return item.kind === "text";
    case "tools":
      return item.kind === "tool";
    case "handoffs":
      return item.kind === "delegate";
    case "decisions":
      return item.kind === "approval" || item.kind === "question";
    case "cost":
      return item.kind === "usage";
    case "problems":
      return (item.kind === "tool" && item.success === false) || (item.kind === "notice" && item.tone !== "done");
  }
}

export function buildTrace(events: StoredRunEvent[], running: boolean): TraceItem[] {
  const items: TraceItem[] = [];
  const openTools = new Map<string, number[]>();
  const delegates = new Map<string, number>();
  const questions = new Map<string, number>();
  let lastStatus: string | null = null;

  const push = (item: TraceItem) => items.push(item);
  for (const { seq, at, event } of events) {
    const key = String(seq);
    const e = event as RunEventPayload;
    switch (e.type) {
      case "text_delta": {
        const last = items[items.length - 1];
        if (last?.kind === "text") last.text += e.delta;
        else push({ kind: "text", key, at, text: e.delta, open: false });
        break;
      }
      case "tool_call": {
        push({ kind: "tool", key, at, tool: e.tool, input: e.input, output: null, success: null });
        openTools.set(e.tool, [...(openTools.get(e.tool) ?? []), items.length - 1]);
        break;
      }
      case "tool_result": {
        const queue = openTools.get(e.tool);
        const index = queue?.shift();
        const target = index !== undefined ? items[index] : undefined;
        if (target?.kind === "tool") {
          target.output = e.output;
          target.success = e.success;
        } else push({ kind: "tool", key, at, tool: e.tool, input: {}, output: e.output, success: e.success });
        break;
      }
      case "approval_required":
        push({ kind: "approval", key, at, tool: e.tool, approvalId: e.approvalId, risk: e.risk, summary: e.summary, reason: e.reason });
        break;
      case "delegate_start":
        push({ kind: "delegate", key, at, agentSlug: e.childAgentSlug, childRunId: e.childRunId, objective: e.objective, done: null });
        delegates.set(e.childSessionId, items.length - 1);
        break;
      case "delegate_done": {
        const index = e.childSessionId ? delegates.get(e.childSessionId) : undefined;
        const target = index !== undefined ? items[index] : undefined;
        if (target?.kind === "delegate") target.done = { status: e.status, summary: e.summary ?? e.output, costCents: e.costCents };
        else push({ kind: "delegate", key, at, agentSlug: e.childAgentSlug, done: { status: e.status, summary: e.summary ?? e.output, costCents: e.costCents } });
        break;
      }
      case "question_asked":
        push({ kind: "question", key, at, approvalId: e.approvalId, question: e.question, options: e.options, answer: null, answered: false });
        questions.set(e.approvalId, items.length - 1);
        break;
      case "question_answered": {
        const index = questions.get(e.approvalId);
        const target = index !== undefined ? items[index] : undefined;
        if (target?.kind === "question") {
          target.answer = e.answer;
          target.answered = true;
        }
        break;
      }
      case "model_usage":
        push({ kind: "usage", key, at, model: e.modelId, tokensIn: e.inputTokens + e.cacheReadTokens + e.cacheWriteTokens, tokensOut: e.outputTokens, costCents: e.costCents, latencyMs: e.latencyMs });
        break;
      case "status":
        if (e.status !== lastStatus && e.status !== "running") push({ kind: "status", key, at, status: e.status, reason: e.reason });
        lastStatus = e.status;
        break;
      case "artifact":
        push({ kind: "artifact", key, at, artifactId: e.artifactId, title: e.title, artifactKind: e.kind });
        break;
      case "limit_reached":
        push({ kind: "notice", key, at, tone: "warn", title: `Limit reached: ${e.limit.replace(/_/g, " ")}`, body: e.message });
        break;
      case "injection_suspected":
        push({ kind: "notice", key, at, tone: "warn", title: `Suspicious instructions in ${e.tool} output`, body: e.excerpt });
        break;
      case "error":
        push({ kind: "notice", key, at, tone: "fail", title: "Error", body: e.message });
        break;
      case "done":
        break;
    }
  }
  const last = items[items.length - 1];
  if (running && last?.kind === "text") last.open = true;
  return items;
}
