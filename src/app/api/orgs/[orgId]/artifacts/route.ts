import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseQuery } from "@/lib/api/http";
import { requireOrgMember } from "@/lib/auth/session";
import { listArtifactsQuery } from "@/contracts/requests";
import { listArtifacts } from "@/lib/artifacts/service";

type RouteContext = { params: Promise<{ orgId: string }> };

/** Outputs of agent work, newest first. Filter by review status, kind, department, run or plan. → Page<Artifact> */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    await requireOrgMember(orgId);
    return dataResponse(await listArtifacts(orgId, parseQuery(request, listArtifactsQuery)));
  } catch (error) {
    return routeError(error);
  }
}
