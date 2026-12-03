import { z } from "zod";
import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { clearSessionCookie, getSession, revokeUserSessions } from "@/lib/auth/session";

const logoutSchema = z.object({ everywhere: z.boolean().default(false) });

/** Sign out this browser, or with `{ everywhere: true }` every device (all earlier session cookies stop working). */
export async function POST(request: Request) {
  try {
    const parsed = logoutSchema.safeParse(await request.json().catch(() => ({})));
    const everywhere = parsed.success ? parsed.data.everywhere : false;
    if (everywhere) {
      const session = await getSession();
      if (session.user) await revokeUserSessions(session.user.id);
    }
    await clearSessionCookie();
    return dataResponse({ ok: true, everywhere });
  } catch (error) {
    return routeError(error);
  }
}
