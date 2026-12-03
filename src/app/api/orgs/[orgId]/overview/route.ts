import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { requireOrgMember } from "@/lib/auth/session";
import { getOverview } from "@/lib/views/company";

type RouteContext = { params: Promise<{ orgId: string }> };

/** Home: what is running, what needs the founder, spend today, recent outputs and plans. → Overview */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    const { membership } = await requireOrgMember(orgId);
    return dataResponse(await getOverview(orgId, membership.role));
  } catch (error) {
    return routeError(error);
  }
}
