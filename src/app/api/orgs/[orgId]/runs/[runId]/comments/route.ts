import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgWriter } from "@/lib/auth/session";
import { runCommentRequest } from "@/contracts/requests";
import { addRunComment } from "@/lib/mission/data";
import { ConflictError, NotFoundError } from "@/lib/utils/error";

type RouteContext = { params: Promise<{ orgId: string; runId: string }> };

/** Comment on a run; the comment lands in its task chat, where the team and later runs see it. → 201 { messageId } */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { orgId, runId } = await context.params;
    const { user } = await requireOrgWriter(orgId);
    const body = await parseJson(request, runCommentRequest);
    const result = await addRunComment({ orgId, runId, userId: user.id, body: body.body });
    if (result.kind === "not_found") throw new NotFoundError("Run not found.");
    if (result.kind === "conflict") throw new ConflictError(result.message);
    return dataResponse(result.value, { status: 201 });
  } catch (error) {
    return routeError(error);
  }
}
