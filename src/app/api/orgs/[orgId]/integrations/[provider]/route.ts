import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { getIntegration } from "@/lib/integrations/data";

type RouteContext = { params: Promise<{ orgId: string; provider: string }> };

/** One integration. → Integration */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId, provider } = await context.params;
    return dataResponse(await getIntegration(orgId, provider));
  } catch (error) {
    return routeError(error);
  }
}
