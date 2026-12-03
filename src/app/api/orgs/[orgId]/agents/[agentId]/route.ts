import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { requireOrgAdmin, requireOrgMember } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";
import { audit } from "@/lib/security/audit";
import { updateAgentRequest } from "@/contracts/requests";
import { listAgents } from "@/lib/views/company";
import { NotFoundError } from "@/lib/utils/error";

type RouteContext = { params: Promise<{ orgId: string; agentId: string }> };

async function findAgent(orgId: string, agentId: string) {
  const agent = (await listAgents(orgId)).find((a) => a.id === agentId || a.slug === agentId);
  if (!agent) throw new NotFoundError("Agent not found.");
  return agent;
}

/** One agent by id or slug. → Agent */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId, agentId } = await context.params;
    await requireOrgMember(orgId);
    return dataResponse(await findAgent(orgId, agentId));
  } catch (error) {
    return routeError(error);
  }
}

/** Permission mode, model pin or tier, and integration skills (owners and admins). → Agent */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { orgId, agentId } = await context.params;
    const { user } = await requireOrgAdmin(orgId);
    const body = await parseJson(request, updateAgentRequest);
    const current = await findAgent(orgId, agentId);
    const row = await prisma.agent.findUniqueOrThrow({ where: { id: current.id }, select: { permissionsJson: true, toolsJson: true } });
    const permissions = JSON.parse(row.permissionsJson ?? "{}") as Record<string, unknown>;
    const tools = JSON.parse(row.toolsJson ?? "{}") as Record<string, unknown>;
    await prisma.agent.update({
      where: { id: current.id },
      data: {
        ...(body.permissionMode ? { permissionsJson: JSON.stringify({ ...permissions, mode: body.permissionMode }) } : {}),
        ...(body.model !== undefined ? { model: body.model ?? "claude-sonnet-sandbox" } : {}),
        ...(body.modelTier !== undefined ? { modelTier: body.modelTier } : {}),
        ...(body.skills ? { toolsJson: JSON.stringify({ ...tools, skillKeys: body.skills }) } : {})
      }
    });
    await audit({ orgId, actorUserId: user.id, action: "agent.updated", targetType: "agent", targetId: current.id, metadata: { change: body } });
    return dataResponse(await findAgent(orgId, current.id));
  } catch (error) {
    return routeError(error);
  }
}
