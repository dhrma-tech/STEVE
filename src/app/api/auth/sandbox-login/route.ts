import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { setSessionCookie } from "@/lib/auth/session";
import { findOrCreateSandboxUser } from "@/lib/auth/sandbox";
import { isSandboxLoginEnabled } from "@/lib/auth/policy";
import { clientIp, enforceRateLimit } from "@/lib/security/rate-limit";
import { sessionDto } from "@/lib/auth/session-dto";
import { guestSignInRequest } from "@/contracts/requests";
import { NotFoundError } from "@/lib/utils/error";

/**
 * Guest sign-in (no GitHub). Offered in development, or in production only while GitHub OAuth is not configured
 * (or ENABLE_SANDBOX_LOGIN=1). 404 when disabled. Sets the session cookie. → Session
 */
export async function POST(request: Request) {
  try {
    await enforceRateLimit("auth", `ip:${clientIp(request)}`);
    if (!isSandboxLoginEnabled()) throw new NotFoundError("Not found.");
    const body = await parseJson(request, guestSignInRequest);
    const user = await findOrCreateSandboxUser(body);
    await setSessionCookie(user.id);
    return dataResponse(await sessionDto());
  } catch (error) {
    return routeError(error);
  }
}
