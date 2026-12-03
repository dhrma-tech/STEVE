import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgWriter } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { retryRunRequest } from "@/contracts/requests";
import { retryRunById } from "@/lib/runs/service";

type RouteContext = { params: Promise<{ orgId: string; runId: string }> };

/** Run a finished task run again, optionally with a changed instruction. → 201 RunSummary (the new run) */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { orgId, runId } = await context.params;
    await requireOrgWriter(orgId);
    const body = await parseJson(request, retryRunRequest);
    await enforceRateLimit("run_start", `org:${orgId}`);
    return dataResponse(await retryRunById(orgId, runId, body.message), { status: 201 });
  } catch (error) {
    return routeError(error);
  }
}
