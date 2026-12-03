import { prisma } from "@/lib/db/client";
import { createCompany, setupCompany } from "@/lib/companies/service";
import { approvePlan, createGoalPlan, getPlan } from "@/lib/agents/plans/store";
import { Worker } from "@/lib/agents/engine/worker";

/**
 * The demo startup: a guest founder and "Northwind Analytics", set up through the same services the API uses.
 * `seedDemoCompany` stops after setup (pnpm db:seed); `runDemoGoal` then gives the Chief of Staff a goal that every
 * department works on, approves the plan and drives a worker until the plan finishes (pnpm demo).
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
    log(`Set up 8 departments; business plan written (${planSource}).`);
  } else {
    log(`Company already set up (${departments} departments).`);
  }
  return { userId: user.id, orgId };
}

async function drain(worker: Worker, until: () => Promise<boolean>, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const handled = await worker.drain({ maxMs: 20_000 });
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
  const done = await drain(worker, async () => ["completed", "failed", "cancelled"].includes(await status()), timeoutMs);
  await worker.stop();
  if (!done) throw new Error("The plan did not finish in time.");
  return getPlan(params.orgId, plan.id);
}
