import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { requireOrgMember } from "@/lib/auth/session";
import { listDepartments } from "@/lib/views/company";

type RouteContext = { params: Promise<{ orgId: string }> };

/** The eight departments with mission, agents, settings and live stats. → Department[] */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    await requireOrgMember(orgId);
    return dataResponse(await listDepartments(orgId));
  } catch (error) {
    return routeError(error);
  }
}
