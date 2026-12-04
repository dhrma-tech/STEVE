import { z } from "zod";
import { dataResponse, errorResponse } from "@/lib/api/responses";
import { routeError } from "@/lib/api/route-errors";
import { createAgent } from "@/lib/agents/data";
import { requireOrgMember } from "@/lib/auth/session";
import { listAgents } from "@/lib/views/company";

const createAgentSchema = z.object({
  departmentId: z.string().trim().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  model: z.string().trim().max(120).nullable().optional(),
  prompt: z.string().trim().max(4000).nullable().optional(),
  skillKeys: z.array(z.string().trim().min(1)).default([]),
  permissionMode: z.enum(["review_required", "sandbox_only", "trusted"]).default("review_required"),
  inboxAddress: z.string().trim().max(180).nullable().optional()
});

type RouteContext = { params: Promise<{ orgId: string }> };

/** Every active agent with its department, mode, model and tools. → Agent[] */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { orgId } = await context.params;
    await requireOrgMember(orgId);
    return dataResponse(await listAgents(orgId));
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    // Membership first: callers outside the company never learn what the payload should look like.
    await requireOrgMember((await context.params).orgId);
    const parsed = createAgentSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return errorResponse("VALIDATION_ERROR", "Agent payload is invalid.", 422, parsed.error.flatten());
    }

    const { orgId } = await context.params;
    const agent = await createAgent({ orgId, ...parsed.data });
    return agent ? dataResponse(agent, { status: 201 }) : errorResponse("NOT_FOUND", "Department not found", 404);
  } catch (error) {
    return routeError(error);
  }
}

