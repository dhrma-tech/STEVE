import { prisma } from "@/lib/db/client";
import { createCompany, setupCompany } from "@/lib/companies/service";
import { approvePlan, createGoalPlan, getPlan } from "@/lib/agents/plans/store";
import { decideApproval } from "@/lib/agents/policy/approval-inbox";
import { Worker } from "@/lib/agents/engine/worker";

/**
 * The demo startup: a guest founder and "Northwind Analytics", set up through the same services the API uses.
 * `seedDemoCompany` stops after setup (pnpm db:seed); `runDemoGoal` then gives the Chief of Staff a goal that every
 * department works on, approves the plan, answers every approval the team asks for (as the founder would in the
 * Inbox) and drives a worker until the plan finishes (pnpm demo). `demoProof` reports what the run proved.
 */

export const DEMO_EMAIL = "founder@northwind.demo";
export const DEMO_COMPANY = "Northwind Analytics";

export async function seedDemoCompany(log: (line: string) => void = () => undefined) {
  const user =
    (await prisma.user.findUnique({ where: { email: DEMO_EMAIL } })) ??
    (await prisma.user.create({ data: { email: DEMO_EMAIL, name: "Demo Founder", preferredName: "Demo Founder", isSandbox: true, onboardingStatus: "complete" } }));
  const existing = await prisma.membership.findFirst({
    where: { userId: user.id, organization: { name: DEMO_COMPANY, deletedAt: null } },
    include: { organization: true }
  });
  let orgId = existing?.organizationId;
  if (!orgId) {
    orgId = (await createCompany(user.id, { name: DEMO_COMPANY })).id;
    log(`Created company ${DEMO_COMPANY} (${orgId}).`);
  }
  const departments = await prisma.department.count({ where: { organizationId: orgId } });
  if (departments === 0) {
    const { planSource } = await setupCompany({
      orgId,
      userId: user.id,
      role: "owner",
      body: {
        description: "Northwind turns a small SaaS team's product data into a weekly analytics brief with the three numbers that matter and why they moved.",
        customer: "Operations and product leads at 20–200 person SaaS companies",
        problem: "Teams have dashboards nobody reads; decisions wait for someone to pull numbers by hand.",
        monetization: "Monthly subscription: Starter $29, Team $99",
        stage: "idea"
      }
    });
    log(`Set up 8 departments; business plan written (${planSource === "model" && process.env.DEMO_MODEL === "scripted" ? "scripted demo model" : planSource}).`);
  } else {
    log(`Company already set up (${departments} departments).`);
  }
  return { userId: user.id, orgId };
}

/** Approve every pending tool approval in the company, as the founder would from the Inbox. Returns what it approved. */
async function approvePending(orgId: string, userId: string, log: (line: string) => void): Promise<number> {
  const pending = await prisma.approval.findMany({ where: { organizationId: orgId, kind: "tool", status: "pending" }, orderBy: { createdAt: "asc" } });
  let approved = 0;
  for (const approval of pending) {
    const result = await decideApproval({ orgId, approvalId: approval.id, userId, role: "owner", action: "approve", scope: "once" });
    if (result.kind === "ok") {
      approved += 1;
      log(`Founder approved: ${approval.description ?? approval.title} (${approval.riskLevel.replace("_", " ")}).`);
    }
  }
  return approved;
}

async function drain(worker: Worker, until: () => Promise<boolean>, timeoutMs: number, between?: () => Promise<unknown>) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const handled = await worker.drain({ maxMs: 20_000 });
    if (between) await between();
    if (await until()) return true;
    if (handled === 0) await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

export async function runDemoGoal(params: { orgId: string; userId: string; goal?: string; timeoutMs?: number; log?: (line: string) => void }) {
  const log = params.log ?? (() => undefined);
  const goal = params.goal ?? "Prepare our public launch: every department gets its part ready.";
  const worker = new Worker({ id: `demo-${process.pid}`, concurrency: 4 });
  const timeoutMs = params.timeoutMs ?? 15 * 60_000;

  const { plan } = await createGoalPlan({ orgId: params.orgId, userId: params.userId, goal, autoApprove: false });
  log(`Goal: "${goal}". The Chief of Staff is planning...`);
  const status = async () => (await prisma.plan.findUnique({ where: { id: plan.id }, select: { status: true } }))?.status ?? "missing";

  if (!(await drain(worker, async () => !["drafting", "replanning"].includes(await status()), timeoutMs))) throw new Error("Planning did not finish in time.");
  if ((await status()) !== "proposed") throw new Error(`Planning ended as "${await status()}".`);
  const proposed = await getPlan(params.orgId, plan.id);
  log(`Plan proposed with ${proposed?.nodes.length ?? 0} steps: ${proposed?.nodes.map((n) => n.department?.name ?? n.title).join(", ")}.`);

  const approved = await approvePlan({ orgId: params.orgId, planId: plan.id, userId: params.userId });
  if (approved.kind !== "ok") throw new Error(`Could not approve the plan: ${approved.kind}`);
  log("Plan approved; the departments are working...");
  const done = await drain(
    worker,
    async () => ["completed", "failed", "cancelled"].includes(await status()),
    timeoutMs,
    () => approvePending(params.orgId, params.userId, log)
  );
  await worker.stop();
  if (!done) throw new Error("The plan did not finish in time.");
  return getPlan(params.orgId, plan.id);
}

/** What a finished demo plan proved, read back from the database. */
export async function demoProof(orgId: string, planId: string) {
  const planRuns = await prisma.run.findMany({ where: { organizationId: orgId, planId }, select: { rootRunId: true } });
  const tree = { organizationId: orgId, rootRunId: { in: [...new Set(planRuns.map((r) => r.rootRunId))] } };
  const sessionIds = (await prisma.run.findMany({ where: tree, select: { sessionId: true } })).map((r) => r.sessionId);
  const [delegations, consults, approvals, sandboxActions, artifacts] = await Promise.all([
    prisma.run.count({ where: { ...tree, kind: "delegation", status: "completed" } }),
    prisma.run.count({ where: { ...tree, kind: "consult", status: "completed" } }),
    prisma.approval.count({ where: { organizationId: orgId, kind: "tool", status: "approved", sessionId: { in: sessionIds } } }),
    prisma.integrationEvent.count({ where: { organizationId: orgId, eventType: { startsWith: "sandbox." } } }),
    prisma.artifact.count({ where: { organizationId: orgId, planId } })
  ]);
  return { delegations, consults, approvals, sandboxActions, artifacts };
}
