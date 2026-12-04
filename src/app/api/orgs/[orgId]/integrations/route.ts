import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { listIntegrations } from "@/lib/integrations/data";

type RouteContext = { params: Promise<{ orgId: string }> };

/** Every integration with its mode (live / sandbox / off) and recent agent actions. → { sandboxEnabled, integrations: Integration[] } */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    return dataResponse(await listIntegrations(orgId));
  } catch (error) {
    return routeError(error);
  }
}
