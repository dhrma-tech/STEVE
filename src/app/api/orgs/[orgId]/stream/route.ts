import { routeError } from "@/lib/api/route-errors";
import { requireOrgMember } from "@/lib/auth/session";
import { resumeCursor, sseStream } from "@/lib/api/sse";
import { newActivityState, pollActivity } from "@/lib/runs/activity";

type RouteContext = { params: Promise<{ orgId: string }> };

/** Company activity (SSE): changed runs, artifacts, plans and inbox counts. See src/contracts/streams.ts. */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    await requireOrgMember(orgId);
    const state = newActivityState(resumeCursor(request));
    return sseStream({
      request,
      pollMs: 1000,
      start: (loop) => loop.send({ type: "connected", cursor: state.cursor.toISOString() }),
      tick: async (loop) => {
        const { messages, cursor } = await pollActivity(orgId, state);
        for (const message of messages) loop.send(message, cursor);
        return "idle";
      }
    });
  } catch (error) {
    return routeError(error);
  }
}
