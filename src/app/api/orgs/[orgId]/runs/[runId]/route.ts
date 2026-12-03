import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { requireOrgMember } from "@/lib/auth/session";
import { getRunDetail } from "@/lib/runs/service";
import { NotFoundError } from "@/lib/utils/error";

type RouteContext = { params: Promise<{ orgId: string; runId: string }> };

/** One run: summary, request and output, handoff, tool calls, children, approvals and artifacts. → RunDetail */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId, runId } = await context.params;
    await requireOrgMember(orgId);
    const detail = await getRunDetail(orgId, runId);
    if (!detail) throw new NotFoundError("Run not found.");
    return dataResponse(detail);
  } catch (error) {
    return routeError(error);
  }
}
