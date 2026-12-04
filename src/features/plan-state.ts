import type { Tone } from "@/ui/state";

export const PLAN_STATE: Record<string, { tone: Tone; label: string }> = {
  drafting: { tone: "running", label: "Planning" },
  proposed: { tone: "needs", label: "Needs your review" },
  running: { tone: "running", label: "Running" },
  replanning: { tone: "running", label: "Replanning" },
  reporting: { tone: "running", label: "Writing the report" },
  completed: { tone: "done", label: "Done" },
  failed: { tone: "fail", label: "Failed" },
  cancelled: { tone: "neutral", label: "Cancelled" }
};

export const STEP_STATE: Record<string, { tone: Tone; label: string }> = {
  pending: { tone: "neutral", label: "Not started" },
  starting: { tone: "wait", label: "Starting" },
  running: { tone: "running", label: "Working" },
  reviewing: { tone: "wait", label: "In review" },
  done: { tone: "done", label: "Done" },
  failed: { tone: "fail", label: "Failed" },
  skipped: { tone: "neutral", label: "Skipped" }
};

/** Steps grouped into layers: a step sits one layer after the latest step it depends on. */
export function layers<T extends { key: string; dependsOn: string[] }>(steps: T[]): T[][] {
  const depth = new Map<string, number>();
  const byKey = new Map(steps.map((s) => [s.key, s]));
  const visit = (step: T, seen: Set<string>): number => {
    if (depth.has(step.key)) return depth.get(step.key)!;
    if (seen.has(step.key)) return 0;
    seen.add(step.key);
    const d = step.dependsOn.reduce((max, key) => {
      const dep = byKey.get(key);
      return dep ? Math.max(max, visit(dep, seen) + 1) : max;
    }, 0);
    depth.set(step.key, d);
    return d;
  };
  steps.forEach((step) => visit(step, new Set()));
  const out: T[][] = [];
  for (const step of steps) (out[depth.get(step.key)!] ??= []).push(step);
  return out.filter(Boolean);
}
