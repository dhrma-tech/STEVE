import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgAdmin } from "@/lib/auth/session";
import { connectIntegrationRequest } from "@/contracts/requests";
import { connectIntegration } from "@/lib/integrations/data";

type RouteContext = { params: Promise<{ orgId: string; provider: string }> };

/** Store credentials (encrypted, never returned) and settings (owners and admins). → Integration */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { orgId, provider } = await context.params;
    const { user } = await requireOrgAdmin(orgId);
    const body = await parseJson(request, connectIntegrationRequest);
    return dataResponse(await connectIntegration({ orgId, provider, userId: user.id, credentials: body.credentials, settings: body.settings }));
  } catch (error) {
    return routeError(error);
  }
}
