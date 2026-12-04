import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { requireOrgAdmin } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { checkIntegration } from "@/lib/integrations/data";

type RouteContext = { params: Promise<{ orgId: string; provider: string }> };

/** Call the provider with a read-only request to prove the credentials work (owners and admins). → Integration */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const { orgId, provider } = await context.params;
    const { user } = await requireOrgAdmin(orgId);
    await enforceRateLimit("run_start", `integration-check:${orgId}`);
    return dataResponse(await checkIntegration({ orgId, provider, userId: user.id }));
  } catch (error) {
    return routeError(error);
  }
}
