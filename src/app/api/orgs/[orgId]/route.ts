import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgAdmin, requireOrgMember } from "@/lib/auth/session";
import { updateCompanyRequest } from "@/contracts/requests";
import { getCompany, updateCompany } from "@/lib/companies/service";

type RouteContext = { params: Promise<{ orgId: string }> };

/** The company, with the caller's role. → Company */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    const { membership } = await requireOrgMember(orgId);
    return dataResponse(await getCompany(orgId, membership.role));
  } catch (error) {
    return routeError(error);
  }
}

/** Rename or describe the company (owners and admins). → Company */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    const { user, membership } = await requireOrgAdmin(orgId);
    const body = await parseJson(request, updateCompanyRequest);
    return dataResponse(await updateCompany(orgId, user.id, membership.role, body));
  } catch (error) {
    return routeError(error);
  }
}
