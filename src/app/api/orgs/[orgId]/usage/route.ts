import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseQuery } from "@/lib/api/http";
import { requireOrgMember } from "@/lib/auth/session";
import { usageQuery } from "@/contracts/requests";
import { getUsage } from "@/lib/views/company";

type RouteContext = { params: Promise<{ orgId: string }> };

/** Model spend over the last `days` (default 30): per day, department, agent and model. → Usage */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    await requireOrgMember(orgId);
    return dataResponse(await getUsage(orgId, parseQuery(request, usageQuery)));
  } catch (error) {
    return routeError(error);
  }
}
