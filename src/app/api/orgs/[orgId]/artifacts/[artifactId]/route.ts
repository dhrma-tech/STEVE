import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { requireOrgMember } from "@/lib/auth/session";
import { getArtifact } from "@/lib/artifacts/service";
import { NotFoundError } from "@/lib/utils/error";

type RouteContext = { params: Promise<{ orgId: string; artifactId: string }> };

/** One artifact with its text content and file versions. → ArtifactDetail */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId, artifactId } = await context.params;
    await requireOrgMember(orgId);
    const artifact = await getArtifact(orgId, artifactId);
    if (!artifact) throw new NotFoundError("Artifact not found.");
    return dataResponse(artifact);
  } catch (error) {
    return routeError(error);
  }
}
