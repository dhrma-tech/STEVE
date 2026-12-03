import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson, parseQuery } from "@/lib/api/http";
import { requireOrgMember, requireOrgWriter } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { listRunsQuery, startRunRequest } from "@/contracts/requests";
import { listRuns, startWork } from "@/lib/runs/service";

type RouteContext = { params: Promise<{ orgId: string }> };

/** Runs, newest first, cursor-paginated. Top-level runs only unless rootOnly=false. → Page<RunSummary> */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    await requireOrgMember(orgId);
    const query = parseQuery(request, listRunsQuery);
    return dataResponse(await listRuns(orgId, query));
  } catch (error) {
    return routeError(error);
  }
}

/** Start work: one instruction for an agent or a department's default agent. → 201 RunSummary */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    const { user } = await requireOrgWriter(orgId);
    const body = await parseJson(request, startRunRequest);
    await enforceRateLimit("run_start", `org:${orgId}`);
    return dataResponse(await startWork({ orgId, userId: user.id, body }), { status: 201 });
  } catch (error) {
    return routeError(error);
  }
}
