import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseQuery } from "@/lib/api/http";
import { requireOrgMember } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";
import { runEventsQuery } from "@/contracts/requests";
import { runEvents } from "@/lib/runs/service";
import { NotFoundError } from "@/lib/utils/error";

type RouteContext = { params: Promise<{ orgId: string; runId: string }> };

/** The run's event log after `after` (exclusive), oldest first. → { events: StoredRunEvent[], lastSeq, hasMore } */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { orgId, runId } = await context.params;
    await requireOrgMember(orgId);
    const query = parseQuery(request, runEventsQuery);
    const run = await prisma.run.findFirst({ where: { id: runId, organizationId: orgId }, select: { id: true, eventSeq: true } });
    if (!run) throw new NotFoundError("Run not found.");
    const events = await runEvents(run.id, query.after, query.limit);
    const last = events.at(-1)?.seq ?? query.after;
    return dataResponse({ events, lastSeq: run.eventSeq, hasMore: last < run.eventSeq });
  } catch (error) {
    return routeError(error);
  }
}
