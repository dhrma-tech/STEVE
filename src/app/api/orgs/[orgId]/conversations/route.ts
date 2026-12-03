import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgMember, requireOrgWriter } from "@/lib/auth/session";
import { createThreadRequest } from "@/contracts/requests";
import { createThread, listThreads } from "@/lib/conversation/service";

type RouteContext = { params: Promise<{ orgId: string }> };

/** Conversations with Cofounder, most recently active first. → Thread[] */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    await requireOrgMember(orgId);
    return dataResponse(await listThreads(orgId));
  } catch (error) {
    return routeError(error);
  }
}

/** Start a conversation. → 201 Thread */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    const { user } = await requireOrgWriter(orgId);
    const body = await parseJson(request, createThreadRequest);
    return dataResponse(await createThread(orgId, user.id, body.title), { status: 201 });
  } catch (error) {
    return routeError(error);
  }
}
