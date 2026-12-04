import { describe, expect, it } from "vitest";
import { joinTurnText } from "./advance";

describe("joinTurnText", () => {
  it("keeps each model turn as its own paragraph", () => {
    expect(joinTurnText("It goes out only after you approve it.", "Working on the outreach sequence.")).toBe(
      "It goes out only after you approve it.\n\nWorking on the outreach sequence."
    );
  });
  it("adds nothing around empty turns", () => {
    expect(joinTurnText("", "First.")).toBe("First.");
    expect(joinTurnText("First.", "")).toBe("First.");
    expect(joinTurnText("First.\n", "  Second.")).toBe("First.\n\nSecond.");
  });
});
