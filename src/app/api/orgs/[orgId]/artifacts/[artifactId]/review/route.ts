import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgWriter } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { reviewArtifactRequest } from "@/contracts/requests";
import { reviewArtifact } from "@/lib/artifacts/service";

type RouteContext = { params: Promise<{ orgId: string; artifactId: string }> };

/**
 * Accept, or request changes (starts a follow-up run for the same agent with the note).
 * → { artifact: ArtifactDetail, followUpRunId: string | null }
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { orgId, artifactId } = await context.params;
    const { user } = await requireOrgWriter(orgId);
    const body = await parseJson(request, reviewArtifactRequest);
    await enforceRateLimit("approval", `user:${user.id}`);
    return dataResponse(await reviewArtifact({ orgId, artifactId, userId: user.id, body }));
  } catch (error) {
    return routeError(error);
  }
}
