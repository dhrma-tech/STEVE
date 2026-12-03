import { routeError } from "@/lib/api/route-errors";
import { requireOrgMember } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";
import { onRunEvents } from "@/lib/agents/engine/run-store";
import { isTerminalStatus } from "@/lib/agents/engine/types";
import { resumeCursor, sseStream } from "@/lib/api/sse";
import { runEventsPage } from "@/lib/runs/service";
import { NotFoundError } from "@/lib/utils/error";

type RouteContext = { params: Promise<{ orgId: string; runId: string }> };

/**
 * Live run trace (SSE). Replays everything after Last-Event-ID / ?after=, then tails the durable event log. Ends with
 * `{ type: "end" }` once the run is finished and every event has been sent. See src/contracts/streams.ts.
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { orgId, runId } = await context.params;
    await requireOrgMember(orgId);
    const run = await prisma.run.findFirst({ where: { id: runId, organizationId: orgId }, select: { id: true, eventSeq: true } });
    if (!run) throw new NotFoundError("Run not found.");
    const resume = Number(resumeCursor(request) ?? 0);
    let cursor = Number.isFinite(resume) && resume > 0 ? resume : 0;

    return sseStream({
      request,
      subscribe: (wake) => onRunEvents(run.id, wake),
      start: (loop) => loop.send({ type: "connected", runId: run.id, lastSeq: run.eventSeq }),
      tick: async (loop) => {
        const page = await runEventsPage(run.id, cursor, 200);
        for (const item of page.events) {
          loop.send({ type: "event", runId: run.id, seq: item.seq, at: item.at, event: item.event }, item.seq);
        }
        cursor = page.scannedTo;
        if (page.full) return "more";
        const current = await prisma.run.findUnique({ where: { id: run.id }, select: { status: true, eventSeq: true } });
        if (!current) return "done";
        if (isTerminalStatus(current.status) && cursor >= current.eventSeq) {
          loop.send({ type: "end", runId: run.id, status: current.status });
          return "done";
        }
        return cursor < current.eventSeq ? "more" : "idle";
      }
    });
  } catch (error) {
    return routeError(error);
  }
}
