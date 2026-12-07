import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgMember, requireOrgWriter } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { SSE_HEADERS, sseMessage } from "@/lib/api/sse";
import { sendMessageRequest } from "@/contracts/requests";
import { listMessages, sendMessage } from "@/lib/conversation/service";

type RouteContext = { params: Promise<{ orgId: string; threadId: string }> };

/** The conversation's messages, oldest first. → Message[] */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId, threadId } = await context.params;
    await requireOrgMember(orgId);
    return dataResponse(await listMessages(orgId, threadId));
  } catch (error) {
    return routeError(error);
  }
}

/**
 * Send a message. The response is an SSE stream (see src/contracts/streams.ts, ConversationStreamMessage):
 * user_message → delta* → message (the stored reply) | error → end. `/run <department> <instruction>` and
 * `/goal <goal>` start work instead of asking the model.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { orgId, threadId } = await context.params;
    const { user } = await requireOrgWriter(orgId);
    const body = await parseJson(request, sendMessageRequest);
    await enforceRateLimit("run_start", `org:${orgId}`);
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (payload: unknown) => {
          try {
            controller.enqueue(encoder.encode(sseMessage(payload)));
          } catch {
            /* the client went away; the reply is still stored */
          }
        };
        try {
          await sendMessage({ orgId, userId: user.id, threadId, body: body.body, page: body.page, emit: send });
        } catch (error) {
          send({ type: "error", code: (error as { code?: string }).code ?? "INTERNAL", message: error instanceof Error ? error.message : "Failed." });
        }
        send({ type: "end" });
        try {
          controller.close();
        } catch {
          /* closed */
        }
      }
    });
    return new Response(stream, { headers: SSE_HEADERS });
  } catch (error) {
    return routeError(error);
  }
}
