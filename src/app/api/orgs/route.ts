import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireUser } from "@/lib/auth/session";
import { createCompanyRequest } from "@/contracts/requests";
import { createCompany } from "@/lib/companies/service";
import { enforceRateLimit } from "@/lib/security/rate-limit";

/** Create a company; the caller becomes its owner. Next: POST /api/orgs/:orgId/setup. → 201 Company */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await parseJson(request, createCompanyRequest);
    // Each company has its own daily model budget: cap how fast one person can create them.
    await enforceRateLimit("company_create", `user:${user.id}`);
    return dataResponse(await createCompany(user.id, body), { status: 201 });
  } catch (error) {
    return routeError(error);
  }
}
