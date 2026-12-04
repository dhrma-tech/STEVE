import { describe, expect, it } from "vitest";
import type { RunEventPayload, StoredRunEvent } from "@/contracts/domain";
import { layers } from "@/features/plan-state";
import { cents, duration } from "@/lib/client/format";
import { buildTrace, matches } from "./model";

let seq = 0;
const ev = (event: RunEventPayload): StoredRunEvent => ({ seq: ++seq, at: "2026-12-04T10:00:00.000Z", event });

describe("buildTrace", () => {
  it("merges text deltas, pairs tool results, nests handoffs and answers", () => {
    const events = [
      ev({ type: "text_delta", delta: "Looking at " }),
      ev({ type: "text_delta", delta: "the repo." }),
      ev({ type: "tool_call", tool: "read_file", input: { path: "a.md" } }),
      ev({ type: "tool_call", tool: "read_file", input: { path: "b.md" } }),
      ev({ type: "tool_result", tool: "read_file", output: "A", success: true }),
      ev({ type: "tool_result", tool: "read_file", output: "B", success: false }),
      ev({ type: "delegate_start", childAgentSlug: "design-agent", childSessionId: "s1", childRunId: "r1", objective: "Logo" }),
      ev({ type: "delegate_done", childAgentSlug: "design-agent", childSessionId: "s1", output: "done", status: "completed", summary: "Made a logo", costCents: 3 }),
      ev({ type: "question_asked", approvalId: "q1", question: "Which name?" }),
      ev({ type: "question_answered", approvalId: "q1", answer: "Steve", status: "answered" }),
      ev({ type: "model_usage", modelId: "m", requestedModelId: "m", tier: null, inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 0, costCents: 1.5, toolCalls: [], latencyMs: 900 }),
      ev({ type: "text_delta", delta: "Wrapping up" })
    ];
    const items = buildTrace(events, true);
    expect(items.map((i) => i.kind)).toEqual(["text", "tool", "tool", "delegate", "question", "usage", "text"]);
    expect(items[0]).toMatchObject({ text: "Looking at the repo.", open: false });
    expect(items[1]).toMatchObject({ input: { path: "a.md" }, output: "A", success: true });
    expect(items[2]).toMatchObject({ input: { path: "b.md" }, output: "B", success: false });
    expect(items[3]).toMatchObject({ childRunId: "r1", done: { summary: "Made a logo", costCents: 3 } });
    expect(items[4]).toMatchObject({ answered: true, answer: "Steve" });
    expect(items[5]).toMatchObject({ tokensIn: 12, tokensOut: 5 });
    expect(items[6]).toMatchObject({ open: true });
    expect(buildTrace(events, false).at(-1)).toMatchObject({ open: false });
  });

  it("filters: cost only under Cost, failures under Problems", () => {
    const items = buildTrace(
      [ev({ type: "tool_call", tool: "x", input: {} }), ev({ type: "tool_result", tool: "x", output: "no", success: false }), ev({ type: "model_usage", modelId: "m", requestedModelId: "m", tier: null, inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, costCents: 1, toolCalls: [], latencyMs: 1 })],
      false
    );
    expect(items.filter((i) => matches(i, "all")).map((i) => i.kind)).toEqual(["tool"]);
    expect(items.filter((i) => matches(i, "cost")).map((i) => i.kind)).toEqual(["usage"]);
    expect(items.filter((i) => matches(i, "problems"))).toHaveLength(1);
  });
});

describe("layers", () => {
  it("puts each step one layer after its latest dependency", () => {
    const steps = [
      { key: "c", dependsOn: ["a", "b"] },
      { key: "a", dependsOn: [] },
      { key: "b", dependsOn: ["a"] },
      { key: "d", dependsOn: [] }
    ];
    expect(layers(steps).map((layer) => layer.map((s) => s.key))).toEqual([["a", "d"], ["b"], ["c"]]);
  });

  it("survives a dependency cycle", () => {
    expect(layers([{ key: "a", dependsOn: ["b"] }, { key: "b", dependsOn: ["a"] }]).flat()).toHaveLength(2);
  });
});

describe("format", () => {
  it("writes money and durations the way the UI reads them", () => {
    expect(cents(12.4)).toBe("12.4¢");
    expect(cents(3)).toBe("3.00¢");
    expect(cents(1250)).toBe("$12.50");
    expect(duration(4500)).toBe("5 s");
    expect(duration(252_000)).toBe("4 m 12 s");
  });
});
