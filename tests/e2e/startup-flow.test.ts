/**
 * End to end through the HTTP API, with the real engine, worker, queue, policy and Postgres. The only stand-in is the
 * model, replaced at the HTTP boundary: the official Anthropic SDK talks to a scripted transport that speaks the
 * Messages API's streaming protocol (src/lib/ai/demo-transport.ts).
 *
 * Flow: guest sign-in → create company → setup (business plan + 8 departments) → give a goal → the Chief of Staff
 * proposes a plan across all eight departments → approve → every department writes its deliverable (two are reviewed);
 * Marketing consults Design, Sales delegates to Support and asks to send an email, which waits in the Inbox until the
 * founder approves it (then it is recorded as a sandbox send: no email key) → report. Then the trace streams over SSE and the persisted artifacts, files and usage are checked.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("../support/next-headers")).nextHeadersMock);

import { prisma } from "@/lib/db/client";
import { drainAll, resetDb } from "@/lib/agents/testing/test-db";
import { resetCircuits } from "@/lib/agents/engine/models";
import { setModelTransport } from "@/lib/ai/anthropic-client";
import { DEMO_MARK, scriptedTransport, type ModelRequest } from "@/lib/ai/demo-transport";
import { DEPARTMENT_SLUGS, artifactSchema, companySchema, departmentSchema, planSchema, runDetailSchema, sessionSchema } from "@/contracts/domain";
import { pageSchema } from "@/contracts/common";
import { runStreamMessageSchema } from "@/contracts/streams";
import * as guestRoute from "@/app/api/auth/sandbox-login/route";
import * as sessionRoute from "@/app/api/auth/session/route";
import * as companiesRoute from "@/app/api/orgs/route";
import * as setupRoute from "@/app/api/orgs/[orgId]/setup/route";
import * as departmentsRoute from "@/app/api/orgs/[orgId]/departments/route";
import * as plansRoute from "@/app/api/orgs/[orgId]/plans/route";
import * as planRoute from "@/app/api/orgs/[orgId]/plans/[planId]/route";
import * as approvePlanRoute from "@/app/api/orgs/[orgId]/plans/[planId]/approve/route";
import * as runsRoute from "@/app/api/orgs/[orgId]/runs/route";
import * as runRoute from "@/app/api/orgs/[orgId]/runs/[runId]/route";
import * as streamRoute from "@/app/api/orgs/[orgId]/runs/[runId]/stream/route";
import * as artifactsRoute from "@/app/api/orgs/[orgId]/artifacts/route";
import * as overviewRoute from "@/app/api/orgs/[orgId]/overview/route";
import * as approvalsRoute from "@/app/api/orgs/[orgId]/approvals/route";
import * as decideRoute from "@/app/api/orgs/[orgId]/approvals/[approvalId]/decide/route";
import * as usageRoute from "@/app/api/orgs/[orgId]/usage/route";
import { call, readSse, signOut } from "../support/http";

const modelCalls: ModelRequest[] = [];

beforeAll(async () => {
  await resetDb();
  resetCircuits();
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("AGENTS_PAUSED", "");
  vi.stubEnv("MODEL_RETRY_BASE_MS", "0");
  vi.stubEnv("RATE_LIMITS", "off");
  vi.stubEnv("AGENT_RUN_BUDGET_CENTS", "5000");
  vi.stubEnv("AGENT_DAILY_BUDGET_CENTS", "100000");
  setModelTransport(scriptedTransport(undefined, (request) => modelCalls.push(request)));
  signOut();
});

afterAll(() => {
  setModelTransport(null);
  vi.unstubAllEnvs();
});

const data = <T,>(res: { body: unknown }) => (res.body as { data: T }).data;

describe("a founder runs a company end to end", () => {
  it("goes from sign-in to reviewed work from all eight departments", { timeout: 240_000 }, async () => {
    // 1. Guest sign-in sets the session cookie.
    const signedIn = await call(guestRoute.POST, { body: { displayName: "Ada Founder", email: "ada@northwind.test" } });
    expect(signedIn.status).toBe(200);
    expect(sessionSchema.parse(data(signedIn)).user?.name).toBe("Ada Founder");

    // 2. Create the company.
    const created = await call(companiesRoute.POST, { body: { name: "Northwind Analytics" } });
    expect(created.status).toBe(201);
    const company = companySchema.parse(data(created));
    const orgId = company.id;
    const params = { orgId };
    expect(sessionSchema.parse(data(await call(sessionRoute.GET))).companies).toHaveLength(1);

    // 3. Setup: business plan from the model, eight departments with agents.
    const setup = await call(setupRoute.POST, {
      params,
      body: { description: "Weekly analytics briefs for small SaaS teams, generated from their product data.", customer: "Ops leads at 20-200 person SaaS companies", stage: "idea" }
    });
    expect(setup.status).toBe(200);
    expect(data<{ planSource: string }>(setup).planSource).toBe("model");
    const plan = await prisma.file.findFirstOrThrow({ where: { organizationId: orgId, path: "Business Plan.md" } });
    expect(plan.contentText).toContain("# Business plan");
    const departments = (data<unknown[]>(await call(departmentsRoute.GET, { params }))).map((d) => departmentSchema.parse(d));
    expect(departments.map((d) => d.slug).sort()).toEqual([...DEPARTMENT_SLUGS].sort());

    // 4. A goal for the whole company: the Chief of Staff plans it.
    const goal = await call(plansRoute.POST, { params, body: { goal: "Prepare our public launch" } });
    expect(goal.status).toBe(201);
    const planId = (data<{ plan: { id: string } }>(goal)).plan.id;
    await drainAll();
    let current = planSchema.parse(data<{ plan: unknown }>(await call(planRoute.GET, { params: { ...params, planId } })).plan);
    expect(current.status).toBe("proposed");
    expect(current.nodes).toHaveLength(8);

    // 5. Approve; the scheduler runs the steps in dependency order, the Reviewer checks two of them.
    const approved = await call(approvePlanRoute.POST, { params: { ...params, planId }, body: {} });
    expect(approved.status).toBe(200);
    await drainAll();

    // 5b. Sales asked to email a prospect: the run is parked until the founder decides. Nothing was sent yet.
    current = planSchema.parse(data<{ plan: unknown }>(await call(planRoute.GET, { params: { ...params, planId } })).plan);
    expect(current.status).toBe("running");
    const inbox = data<{ items: Array<{ id: string; toolName: string; risk: string }> }>(await call(approvalsRoute.GET, { params }));
    expect(inbox.items).toHaveLength(1);
    expect(inbox.items[0]).toMatchObject({ toolName: "email_send", risk: "external_comms" });
    expect(await prisma.integrationEvent.count({ where: { organizationId: orgId } })).toBe(0);
    const salesRun = await prisma.run.findFirstOrThrow({ where: { organizationId: orgId, kind: "plan_node", status: "waiting_approval" } });
    expect((await prisma.agent.findUniqueOrThrow({ where: { id: salesRun.agentId } })).slug).toBe("sales-default");
    const decided = await call(decideRoute.POST, { params: { ...params, approvalId: inbox.items[0]!.id }, body: { action: "approve" } });
    expect(decided.status).toBe(200);
    await drainAll();
    // Approved and carried out in sandbox mode: recorded, labelled, never sent.
    const sandboxSend = await prisma.integrationEvent.findFirstOrThrow({ where: { organizationId: orgId } });
    expect(sandboxSend).toMatchObject({ eventType: "sandbox.email_send", status: "sandbox_recorded" });

    // Delegation and a consult happened as their own runs, linked to their parents.
    const delegation = await prisma.run.findFirstOrThrow({ where: { organizationId: orgId, kind: "delegation" } });
    expect(delegation).toMatchObject({ status: "completed", parentRunId: salesRun.id, depth: 1 });
    expect((await prisma.agent.findUniqueOrThrow({ where: { id: delegation.agentId } })).slug).toBe("support-default");
    const consult = await prisma.run.findFirstOrThrow({ where: { organizationId: orgId, kind: "consult" } });
    expect(consult.status).toBe("completed");
    expect((await prisma.agent.findUniqueOrThrow({ where: { id: consult.agentId } })).slug).toBe("design-default");

    current = planSchema.parse(data<{ plan: unknown }>(await call(planRoute.GET, { params: { ...params, planId } })).plan);
    expect(current.status).toBe("completed");
    expect(current.nodes.every((node) => node.status === "done")).toBe(true);
    expect(current.nodes.filter((node) => node.reviewResult?.verdict === "pass").map((n) => n.key).sort()).toEqual(["engineering", "marketing"]);
    expect(current.reportText).toBeTruthy();

    // Every department's agent ran with its own charter.
    const departmentCalls = new Set(modelCalls.map((c) => /You are (\w+) Agent, the (\w+) agent/.exec(c.system)?.[2]).filter(Boolean));
    expect([...departmentCalls].sort()).toEqual(["Design", "Engineering", "Finance", "Legal", "Marketing", "Operations", "Sales", "Support"]);

    // 6. Each department's deliverable is a versioned workspace file and a reviewable artifact.
    const documents = pageSchema(artifactSchema).parse(data(await call(artifactsRoute.GET, { params, query: { kind: "document", limit: "50" } })));
    const toReview = documents.items.filter((a) => a.department && a.reviewStatus === "pending_review");
    const byDepartment = new Map(toReview.map((a) => [a.department!.slug, a]));
    expect(toReview).toHaveLength(8);
    expect([...byDepartment.keys()].sort()).toEqual([...DEPARTMENT_SLUGS].sort());
    // The delegated note is kept but reviewed through the step that asked for it.
    expect(documents.items.find((a) => a.title.includes("objection") || a.title.includes("Objection"))?.reviewStatus).toBe("not_required");
    for (const artifact of byDepartment.values()) {
      expect(artifact.title).not.toContain("/"); // the handoff's human title, not the path
      const file = await prisma.file.findUniqueOrThrow({ where: { id: artifact.fileId! } });
      expect(file.contentText).toContain(DEMO_MARK);
      expect(file.path).toMatch(new RegExp(`^${artifact.department!.slug}/`));
    }

    // 7. The trace of one step streams over SSE from the durable log, in order, ending with `end`.
    const steps = pageSchema(runDetailSchema.pick({ id: true, kind: true, status: true, department: true }).passthrough()).parse(
      data(await call(runsRoute.GET, { params, query: { kind: "plan_node", limit: "20" } }))
    );
    expect(steps.items).toHaveLength(8);
    const engineering = steps.items.find((r) => r.department?.slug === "engineering")!;
    const detail = runDetailSchema.parse(data(await call(runRoute.GET, { params: { ...params, runId: engineering.id } })));
    // finish_run is not a tool call in the trace: it becomes the run's handoff.
    expect(detail.toolCallList.map((t) => t.tool)).toEqual(["write_file"]);
    expect(detail.handoff?.status).toBe("done");
    const res = await call(streamRoute.GET, { params: { ...params, runId: engineering.id } });
    const messages = (await readSse(res.raw, (all) => all.some((m) => m.data.type === "end"))).map((m) => runStreamMessageSchema.parse(m.data));
    const seqs = messages.flatMap((m) => (m.type === "event" ? [m.seq] : []));
    expect(seqs).toEqual(seqs.map((_, i) => i + 1));
    const types = messages.flatMap((m) => (m.type === "event" ? [m.event.type] : []));
    expect(types).toEqual(expect.arrayContaining(["status", "tool_call", "tool_result", "artifact", "model_usage", "done"]));
    expect(messages.at(-1)).toMatchObject({ type: "end", status: "completed" });

    // 8. Cost is tracked: per run, and in the usage report.
    const usage = data<{ totalCents: number; byDepartment: Array<{ label: string }> }>(await call(usageRoute.GET, { params }));
    expect(usage.totalCents).toBeGreaterThan(0);
    expect(usage.byDepartment.length).toBeGreaterThanOrEqual(8);
    const overview = data<{ counts: { activeRuns: number; artifactsToReview: number } }>(await call(overviewRoute.GET, { params }));
    expect(overview.counts.activeRuns).toBe(0);
    // Eight deliverables and the plan report; step reports that only point at their document need no second review.
    expect(overview.counts.artifactsToReview).toBe(10); // + the business plan written at setup
  });
});
