import { describe, expect, it } from "vitest";
import { AgentsPausedError, assertAgentsNotPaused, isAgentExecutionPaused } from "@/lib/agents/flags";

const env = (values: Record<string, string | undefined>) => values as unknown as NodeJS.ProcessEnv;

describe("agent flags", () => {
  it("kill switch throws AgentsPausedError only when on", () => {
    expect(isAgentExecutionPaused(env({}))).toBe(false);
    for (const on of ["1", "true", "TRUE", " yes ", "on"]) expect(isAgentExecutionPaused(env({ AGENTS_PAUSED: on }))).toBe(true);
    expect(() => assertAgentsNotPaused(env({}))).not.toThrow();
    expect(() => assertAgentsNotPaused(env({ AGENTS_PAUSED: "1" }))).toThrow(AgentsPausedError);
  });
});
