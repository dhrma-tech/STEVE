import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgAdmin } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { setupCompanyRequest } from "@/contracts/requests";
import { setupCompany } from "@/lib/companies/service";

type RouteContext = { params: Promise<{ orgId: string }> };

/**
 * One call from a named company to a working team: writes the business plan (with the model when configured) and
 * creates the eight departments with their agents. Safe to repeat: the plan gets a new version.
 * → { company: Company, planSource: "model" | "template" }
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    const { user, membership } = await requireOrgAdmin(orgId);
    const body = await parseJson(request, setupCompanyRequest);
    await enforceRateLimit("run_start", `org:${orgId}`);
    return dataResponse(await setupCompany({ orgId, userId: user.id, role: membership.role, body }));
  } catch (error) {
    return routeError(error);
  }
}
