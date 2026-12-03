import { prisma } from "@/lib/db/client";
import { toArtifacts, toRunSummaries } from "@/lib/dto";
import type { ActivityMessage } from "@/contracts/streams";

/**
 * The company-wide activity feed behind `GET /api/orgs/:orgId/stream`: runs, artifacts and plans that changed since a
 * cursor, plus inbox counts. Delivery is at-least-once: the query window overlaps the previous one by a few seconds
 * (rows commit out of timestamp order) and repeats are dropped by (id, updatedAt).
 */

const OVERLAP_MS = 3000;
const BATCH = 100;

export type ActivityState = { cursor: Date; seen: Map<string, number>; inbox: string | null };

export function newActivityState(cursor: string | null): ActivityState {
  const at = cursor ? new Date(cursor) : new Date();
  return { cursor: Number.isNaN(at.getTime()) ? new Date() : at, seen: new Map(), inbox: null };
}

function fresh(state: ActivityState, key: string, updatedAt: Date): boolean {
  const time = updatedAt.getTime();
  if (state.seen.get(key) === time) return false;
  state.seen.set(key, time);
  return true;
}

export async function pollActivity(orgId: string, state: ActivityState): Promise<{ messages: ActivityMessage[]; cursor: string }> {
  const since = new Date(state.cursor.getTime() - OVERLAP_MS);
  const [runs, artifacts, plans, approvals, questions] = await Promise.all([
    prisma.run.findMany({ where: { organizationId: orgId, updatedAt: { gt: since } }, orderBy: { updatedAt: "asc" }, take: BATCH }),
    prisma.artifact.findMany({ where: { organizationId: orgId, updatedAt: { gt: since } }, orderBy: { updatedAt: "asc" }, take: BATCH }),
    prisma.plan.findMany({ where: { organizationId: orgId, updatedAt: { gt: since } }, orderBy: { updatedAt: "asc" }, take: 20, include: { nodes: { select: { status: true } } } }),
    prisma.approval.count({ where: { organizationId: orgId, status: "pending", kind: "tool" } }),
    prisma.approval.count({ where: { organizationId: orgId, status: "pending", kind: "question" } })
  ]);

  const messages: ActivityMessage[] = [];
  const changedRuns = runs.filter((run) => fresh(state, `run:${run.id}`, run.updatedAt));
  for (const run of await toRunSummaries(changedRuns)) messages.push({ type: "run", run });
  const changedArtifacts = artifacts.filter((row) => fresh(state, `artifact:${row.id}`, row.updatedAt));
  for (const artifact of await toArtifacts(changedArtifacts)) messages.push({ type: "artifact", artifact });
  for (const plan of plans.filter((row) => fresh(state, `plan:${row.id}`, row.updatedAt))) {
    const live = plan.nodes.filter((node) => node.status !== "skipped");
    messages.push({
      type: "plan",
      plan: {
        id: plan.id,
        goal: plan.goal,
        status: plan.status as never,
        outcome: plan.outcome,
        steps: live.length,
        done: live.filter((node) => node.status === "done").length,
        estimatedCostCents: plan.estimatedCostCents,
        createdAt: plan.createdAt.toISOString(),
        finishedAt: plan.finishedAt?.toISOString() ?? null
      }
    });
  }
  const inbox = `${approvals}:${questions}`;
  if (inbox !== state.inbox) {
    state.inbox = inbox;
    messages.push({ type: "inbox", pendingApprovals: approvals, pendingQuestions: questions });
  }

  const newest = [...runs, ...artifacts, ...plans].reduce((max, row) => (row.updatedAt > max ? row.updatedAt : max), state.cursor);
  state.cursor = newest;
  // Forget keys that fell out of the overlap window.
  if (state.seen.size > 5000) {
    const floor = since.getTime();
    for (const [key, time] of state.seen) if (time < floor) state.seen.delete(key);
  }
  return { messages, cursor: newest.toISOString() };
}
