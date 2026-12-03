import type { z } from "zod";
import type { Agent as AgentRow } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import { buildToolset } from "@/lib/agents/tools/registry";
import { classifyToolCall } from "@/lib/agents/policy/risk";
import { parsePermissionMode } from "@/lib/agents/run-scope";
import { SYSTEM_AGENT_SLUGS } from "@/lib/agents/plans/system-agents";
import { spendToday } from "@/lib/agents/policy/spend";
import { getOrgPolicy } from "@/lib/agents/policy/store";
import { defaultDailyBudgetCents } from "@/lib/agents/policy/limits";
import { listPlans } from "@/lib/agents/plans/store";
import { charterFor } from "@/server/departments/charters";
import { modelConfigured } from "@/lib/ai/complete";
import { usingScriptedModel } from "@/lib/ai/anthropic-client";
import { toArtifacts, toRunSummaries } from "@/lib/dto";
import { getCompany } from "@/lib/companies/service";
import { audit } from "@/lib/security/audit";
import type { Agent, Department, DepartmentSlug, Overview, PlanSummary, Usage } from "@/contracts/domain";
import type { updateDepartmentRequest, usageQuery } from "@/contracts/requests";
import { NotFoundError } from "@/lib/utils/error";

/** Read models for the company's departments, agents, home overview and usage. Callers check membership. */

const ACTIVE = ["queued", "running", "waiting_approval", "waiting_children"];
const WAITING = ["waiting_approval"];

function skillsOf(agent: Pick<AgentRow, "toolsJson">): string[] {
  try {
    const cfg = JSON.parse(agent.toolsJson ?? "{}") as { skillKeys?: unknown };
    return Array.isArray(cfg.skillKeys) ? cfg.skillKeys.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function modeOf(agent: Pick<AgentRow, "permissionsJson">) {
  try {
    return parsePermissionMode((JSON.parse(agent.permissionsJson ?? "{}") as { mode?: unknown }).mode);
  } catch {
    return parsePermissionMode(undefined);
  }
}

const AGENT_STATUSES = new Set(["idle", "running", "paused", "error", "archived"]);
const TIERS = new Set(["triage", "worker", "planner"]);

export async function listAgents(orgId: string): Promise<Agent[]> {
  const rows = await prisma.agent.findMany({
    where: { organizationId: orgId, archivedAt: null },
    include: { department: { select: { id: true, name: true, slug: true } } },
    orderBy: [{ department: { sortOrder: "asc" } }, { isDefault: "desc" }, { name: "asc" }]
  });
  return rows.map((agent) => {
    const skills = skillsOf(agent);
    return {
      id: agent.id,
      slug: agent.slug,
      name: agent.name,
      role: agent.role,
      department: agent.department,
      status: (AGENT_STATUSES.has(agent.status) ? agent.status : "idle") as Agent["status"],
      isDefault: agent.isDefault,
      isSystem: SYSTEM_AGENT_SLUGS.has(agent.slug),
      permissionMode: modeOf(agent),
      model: agent.model && agent.model !== "claude-sonnet-sandbox" ? agent.model : null,
      modelTier: agent.modelTier && TIERS.has(agent.modelTier) ? (agent.modelTier as Agent["modelTier"]) : null,
      skills,
      tools: buildToolset(skills).map((tool) => ({ name: tool.definition.name, risk: classifyToolCall(tool.definition.name) }))
    };
  });
}

export async function listDepartments(orgId: string): Promise<Department[]> {
  const [departments, agents, runs, toReview, today] = await Promise.all([
    prisma.department.findMany({ where: { organizationId: orgId }, orderBy: { sortOrder: "asc" } }),
    prisma.agent.findMany({
      where: { organizationId: orgId, archivedAt: null },
      select: { id: true, name: true, slug: true, status: true, isDefault: true, departmentId: true },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }]
    }),
    prisma.run.findMany({ where: { organizationId: orgId, status: { in: ACTIVE } }, select: { agentId: true, status: true } }),
    prisma.artifact.groupBy({ by: ["departmentId"], where: { organizationId: orgId, reviewStatus: "pending_review" }, _count: { _all: true } }),
    spendToday(orgId)
  ]);
  const departmentOfAgent = new Map(agents.map((agent) => [agent.id, agent.departmentId]));
  const active = new Map<string, number>();
  const waiting = new Map<string, number>();
  for (const run of runs) {
    const dept = departmentOfAgent.get(run.agentId);
    if (!dept) continue;
    active.set(dept, (active.get(dept) ?? 0) + 1);
    if (WAITING.includes(run.status)) waiting.set(dept, (waiting.get(dept) ?? 0) + 1);
  }
  const review = new Map(toReview.map((row) => [row.departmentId, row._count._all]));

  return departments
    .filter((department) => charterFor(department.slug))
    .map((department) => {
      const charter = charterFor(department.slug)!;
      return {
        id: department.id,
        slug: department.slug as DepartmentSlug,
        name: department.name,
        description: department.description,
        mission: charter.mission,
        deliverables: charter.deliverables.map((d) => d.title),
        agents: agents
          .filter((agent) => agent.departmentId === department.id && !SYSTEM_AGENT_SLUGS.has(agent.slug))
          .map(({ id, name, slug, status, isDefault }) => ({ id, name, slug, status, isDefault })),
        settings: {
          modelTier: department.modelTier && TIERS.has(department.modelTier) ? (department.modelTier as Department["settings"]["modelTier"]) : null,
          effort: (department.effort as Department["settings"]["effort"]) ?? null,
          maxTurns: department.maxTurns,
          dailyBudgetCents: department.dailyBudgetCents
        },
        stats: {
          activeRuns: active.get(department.id) ?? 0,
          waitingRuns: waiting.get(department.id) ?? 0,
          artifactsToReview: review.get(department.id) ?? 0,
          spentTodayCents: Math.round((today.byDepartment.get(department.id) ?? 0) * 100) / 100
        }
      };
    });
}

/** By id or slug. */
export async function getDepartment(orgId: string, idOrSlug: string): Promise<Department> {
  const department = (await listDepartments(orgId)).find((d) => d.id === idOrSlug || d.slug === idOrSlug);
  if (!department) throw new NotFoundError("Department not found.");
  return department;
}

export async function updateDepartment(orgId: string, userId: string, idOrSlug: string, body: z.infer<typeof updateDepartmentRequest>): Promise<Department> {
  const row = await prisma.department.findFirst({ where: { organizationId: orgId, OR: [{ id: idOrSlug }, { slug: idOrSlug }] } });
  if (!row) throw new NotFoundError("Department not found.");
  await prisma.department.update({
    where: { id: row.id },
    data: {
      ...(body.modelTier !== undefined ? { modelTier: body.modelTier } : {}),
      ...(body.effort !== undefined ? { effort: body.effort } : {}),
      ...(body.maxTurns !== undefined ? { maxTurns: body.maxTurns } : {}),
      ...(body.dailyBudgetCents !== undefined ? { dailyBudgetCents: body.dailyBudgetCents } : {})
    }
  });
  await audit({ orgId, actorUserId: userId, action: "department.settings_changed", targetType: "department", targetId: row.id, metadata: body });
  return getDepartment(orgId, row.id);
}

export async function getOverview(orgId: string, role: string): Promise<Overview> {
  const [company, departments, activeRows, recentArtifacts, approvals, questions, plansToReview, artifactsToReview, memoriesToReview, policy, today, plans, lastActivity] =
    await Promise.all([
      getCompany(orgId, role),
      listDepartments(orgId),
      prisma.run.findMany({ where: { organizationId: orgId, parentRunId: null, status: { in: ACTIVE } }, orderBy: { createdAt: "desc" }, take: 20 }),
      prisma.artifact.findMany({ where: { organizationId: orgId, reviewStatus: { not: "not_required" } }, orderBy: { createdAt: "desc" }, take: 8 }),
      prisma.approval.count({ where: { organizationId: orgId, status: "pending", kind: "tool" } }),
      prisma.approval.count({ where: { organizationId: orgId, status: "pending", kind: "question" } }),
      prisma.plan.count({ where: { organizationId: orgId, status: "proposed" } }),
      prisma.artifact.count({ where: { organizationId: orgId, reviewStatus: "pending_review" } }),
      prisma.orgMemory.count({ where: { organizationId: orgId, status: "proposed" } }),
      getOrgPolicy(orgId),
      spendToday(orgId),
      listPlans(orgId, 5),
      prisma.run.groupBy({ by: ["agentId"], where: { organizationId: orgId }, _max: { updatedAt: true } })
    ]);
  const agentDept = new Map((await prisma.agent.findMany({ where: { organizationId: orgId }, select: { id: true, departmentId: true } })).map((a) => [a.id, a.departmentId]));
  const lastByDept = new Map<string, Date>();
  for (const row of lastActivity) {
    const dept = agentDept.get(row.agentId);
    const at = row._max.updatedAt;
    if (dept && at && (!lastByDept.get(dept) || at > lastByDept.get(dept)!)) lastByDept.set(dept, at);
  }
  return {
    company,
    counts: {
      activeRuns: activeRows.length,
      waitingForYou: approvals + questions + plansToReview + artifactsToReview + memoriesToReview,
      approvals,
      questions,
      plansToReview,
      artifactsToReview,
      memoriesToReview
    },
    spend: { todayCents: Math.round(today.totalCents * 100) / 100, dailyBudgetCents: policy.dailyBudgetCents ?? defaultDailyBudgetCents(), paused: policy.agentsPaused },
    departments: departments.map((d) => ({
      id: d.id,
      slug: d.slug,
      name: d.name,
      activeRuns: d.stats.activeRuns,
      waitingRuns: d.stats.waitingRuns,
      lastActivityAt: lastByDept.get(d.id)?.toISOString() ?? null
    })),
    activeRuns: await toRunSummaries(activeRows),
    recentArtifacts: await toArtifacts(recentArtifacts),
    plans: plans as PlanSummary[],
    model: { configured: modelConfigured(), provider: usingScriptedModel() ? "scripted-demo" : "anthropic" }
  };
}

/** Spend over the last N days from usage records (agent run trees, chat and setup calls), with breakdowns from runs. */
export async function getUsage(orgId: string, query: z.infer<typeof usageQuery>): Promise<Usage> {
  const to = new Date();
  const from = new Date(to.getTime() - query.days * 24 * 60 * 60 * 1000);
  const [records, runs, policy, today] = await Promise.all([
    prisma.usageRecord.findMany({
      where: { organizationId: orgId, category: "tokens", occurredAt: { gte: from } },
      select: { costCents: true, quantity: true, occurredAt: true }
    }),
    prisma.run.findMany({
      where: { organizationId: orgId, createdAt: { gte: from } },
      select: { id: true, parentRunId: true, agentId: true, costCents: true, tokensIn: true, tokensOut: true, stateJson: true }
    }),
    getOrgPolicy(orgId),
    spendToday(orgId)
  ]);

  const byDayMap = new Map<string, { costCents: number; tokens: number }>();
  for (let i = query.days - 1; i >= 0; i--) {
    byDayMap.set(new Date(to.getTime() - i * 86_400_000).toISOString().slice(0, 10), { costCents: 0, tokens: 0 });
  }
  let totalCents = 0;
  let totalTokens = 0;
  for (const record of records) {
    const day = record.occurredAt.toISOString().slice(0, 10);
    const entry = byDayMap.get(day) ?? { costCents: 0, tokens: 0 };
    entry.costCents += record.costCents;
    entry.tokens += record.quantity;
    byDayMap.set(day, entry);
    totalCents += record.costCents;
    totalTokens += record.quantity;
  }

  // Each run's own spend (its cost minus what its children cost), attributed to its agent, department and model.
  const childCost = new Map<string, number>();
  for (const run of runs) if (run.parentRunId) childCost.set(run.parentRunId, (childCost.get(run.parentRunId) ?? 0) + run.costCents);
  const agents = await prisma.agent.findMany({
    where: { id: { in: [...new Set(runs.map((r) => r.agentId))] } },
    select: { id: true, name: true, department: { select: { id: true, name: true } } }
  });
  const agentById = new Map(agents.map((a) => [a.id, a]));
  type Bucket = { key: string; label: string; costCents: number; tokens: number; runs: number };
  const add = (map: Map<string, Bucket>, key: string, label: string, cost: number, tokens: number) => {
    const bucket = map.get(key) ?? { key, label, costCents: 0, tokens: 0, runs: 0 };
    bucket.costCents += cost;
    bucket.tokens += tokens;
    bucket.runs += 1;
    map.set(key, bucket);
  };
  const byAgent = new Map<string, Bucket>();
  const byDepartment = new Map<string, Bucket>();
  const byModel = new Map<string, Bucket>();
  for (const run of runs) {
    const own = Math.max(0, run.costCents - (childCost.get(run.id) ?? 0));
    const tokens = run.tokensIn + run.tokensOut;
    const agent = agentById.get(run.agentId);
    add(byAgent, run.agentId, agent?.name ?? "Agent", own, tokens);
    if (agent) add(byDepartment, agent.department.id, agent.department.name, own, tokens);
    let model = "unknown";
    try {
      model = (JSON.parse(run.stateJson ?? "{}") as { modelId?: string }).modelId ?? "unknown";
    } catch {
      /* keep unknown */
    }
    add(byModel, model, model, own, tokens);
  }
  const sorted = (map: Map<string, Bucket>) =>
    [...map.values()].map((b) => ({ ...b, costCents: Math.round(b.costCents * 100) / 100 })).sort((a, b) => b.costCents - a.costCents);

  return {
    from: from.toISOString(),
    to: to.toISOString(),
    totalCents,
    totalTokens,
    todayCents: Math.round(today.totalCents * 100) / 100,
    dailyBudgetCents: policy.dailyBudgetCents ?? defaultDailyBudgetCents(),
    byDay: [...byDayMap.entries()].map(([date, value]) => ({ date, ...value })),
    byDepartment: sorted(byDepartment),
    byAgent: sorted(byAgent),
    byModel: sorted(byModel)
  };
}
