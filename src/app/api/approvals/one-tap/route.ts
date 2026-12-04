import { z } from "zod";
import { dataResponse, errorResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { previewOneTap, redeemOneTap } from "@/lib/agents/policy/approval-inbox";
import { decideResponse } from "@/lib/agents/policy/decide-response";
import { clientIp, rateLimitResponse } from "@/lib/security/rate-limit";

const schema = z.object({ token: z.string().min(10).max(2000) });

/**
 * Carry out a one-tap approve or deny from an email. The signed token is the authorization (no session needed); it
 * names the approval, the decision and the person, expires, and works once. Only POST acts, from the confirmation
 * page, so a link scanner that opens the link changes nothing.
 */
export async function POST(request: Request) {
  try {
    const limited = await rateLimitResponse("approval", `ip:${clientIp(request)}`);
    if (limited) return limited;
    const parsed = schema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return errorResponse("VALIDATION_ERROR", "A token is required.", 422);
    return decideResponse(await redeemOneTap(parsed.data.token));
  } catch (error) {
    return routeError(error);
  }
}

/**
 * What a one-tap link would do, for its confirmation page. Reads only; the signed token is the credential.
 * → OneTapPreview · 422 when the link is malformed, forged, expired, or its approval is gone (message says which).
 */
export async function GET(request: Request) {
  try {
    const limited = await rateLimitResponse("approval", `ip:${clientIp(request)}`);
    if (limited) return limited;
    const token = new URL(request.url).searchParams.get("token") ?? "";
    const preview = await previewOneTap(token);
    if (preview.kind === "invalid") return errorResponse("VALIDATION_ERROR", preview.message, 422);
    const { approvalId, decision, status, summary, risk, agentName, payload } = preview;
    return dataResponse({ approvalId, decision, status, summary, risk, agentName, payload });
  } catch (error) {
    return routeError(error);
  }
}
