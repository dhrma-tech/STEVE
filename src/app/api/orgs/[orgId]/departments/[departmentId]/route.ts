import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgAdmin, requireOrgMember } from "@/lib/auth/session";
import { updateDepartmentRequest } from "@/contracts/requests";
import { getDepartment, updateDepartment } from "@/lib/views/company";

type RouteContext = { params: Promise<{ orgId: string; departmentId: string }> };

/** One department by id or slug. → Department */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId, departmentId } = await context.params;
    await requireOrgMember(orgId);
    return dataResponse(await getDepartment(orgId, departmentId));
  } catch (error) {
    return routeError(error);
  }
}

/** Department model tier, effort, turn cap and daily budget (owners and admins). → Department */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { orgId, departmentId } = await context.params;
    const { user } = await requireOrgAdmin(orgId);
    const body = await parseJson(request, updateDepartmentRequest);
    return dataResponse(await updateDepartment(orgId, user.id, departmentId, body));
  } catch (error) {
    return routeError(error);
  }
}
