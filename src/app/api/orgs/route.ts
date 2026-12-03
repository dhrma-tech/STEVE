import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireUser } from "@/lib/auth/session";
import { createCompanyRequest } from "@/contracts/requests";
import { createCompany } from "@/lib/companies/service";

/** Create a company; the caller becomes its owner. Next: POST /api/orgs/:orgId/setup. → 201 Company */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await parseJson(request, createCompanyRequest);
    return dataResponse(await createCompany(user.id, body), { status: 201 });
  } catch (error) {
    return routeError(error);
  }
}
