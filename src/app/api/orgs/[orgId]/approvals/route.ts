import { dataResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { requireOrgMember } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";
import { toApprovals } from "@/lib/dto";

type RouteContext = { params: Promise<{ orgId: string }> };

/**
 * The inbox: tool calls waiting for approval and questions agents asked, oldest first (at most 200).
 * Decide with POST /approvals/:id/decide (tools), /agent-questions/:id/answer (questions) or /approvals/batch.
 * → { items: Approval[], role }
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    const { membership } = await requireOrgMember(orgId);
    const rows = await prisma.approval.findMany({
      where: { organizationId: orgId, status: "pending", sessionId: { not: null }, kind: { in: ["tool", "question"] } },
      orderBy: { createdAt: "asc" },
      take: 200
    });
    return dataResponse({ items: await toApprovals(rows), role: membership.role });
  } catch (error) {
    return routeError(error);
  }
}
