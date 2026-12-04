import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { requireOrgAdmin } from "@/lib/auth/session";
import { disconnectIntegration } from "@/lib/integrations/data";

type RouteContext = { params: Promise<{ orgId: string; provider: string }> };

/** Forget the company's credentials and settings (owners and admins). → Integration */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const { orgId, provider } = await context.params;
    const { user } = await requireOrgAdmin(orgId);
    return dataResponse(await disconnectIntegration({ orgId, provider, userId: user.id }));
  } catch (error) {
    return routeError(error);
  }
}
