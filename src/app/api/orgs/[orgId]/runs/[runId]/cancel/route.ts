import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { requireOrgWriter } from "@/lib/auth/session";
import { cancelRunById } from "@/lib/runs/service";

type RouteContext = { params: Promise<{ orgId: string; runId: string }> };

/** Stop a run tree (the whole tree when called on a child). → RunSummary · 409 when already finished */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const { orgId, runId } = await context.params;
    await requireOrgWriter(orgId);
    return dataResponse(await cancelRunById(orgId, runId));
  } catch (error) {
    return routeError(error);
  }
}
