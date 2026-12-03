import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { sessionDto } from "@/lib/auth/session-dto";

/** Who is signed in (user is null when nobody is), their companies, and the sign-in methods offered. → Session */
export async function GET() {
  try {
    return dataResponse(await sessionDto());
  } catch (error) {
    return routeError(error);
  }
}
