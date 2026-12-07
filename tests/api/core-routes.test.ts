/**
 * Happy paths (and the interesting refusals) of the core API not covered by runs-and-artifacts or the e2e test:
 * company, departments, agents, overview, usage, conversations, approvals inbox.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("../support/next-headers")).nextHeadersMock);

import { prisma } from "@/lib/db/client";
import { drainAll, resetDb } from "@/lib/agents/testing/test-db";
import { resetCircuits } from "@/lib/agents/engine/models";
import { setModelTransport } from "@/lib/ai/anthropic-client";
import { scriptedTransport } from "@/lib/ai/demo-transport";
import { agentSchema, approvalSchema, companySchema, departmentSchema, messageSchema, overviewSchema, threadSchema, usageSchema } from "@/contracts/domain";
import { conversationStreamMessageSchema } from "@/contracts/streams";
import * as guestRoute from "@/app/api/auth/sandbox-login/route";
import * as logoutRoute from "@/app/api/auth/logout/route";
import * as companiesRoute from "@/app/api/orgs/route";
import * as companyRoute from "@/app/api/orgs/[orgId]/route";
import * as setupRoute from "@/app/api/orgs/[orgId]/setup/route";
import * as departmentsRoute from "@/app/api/orgs/[orgId]/departments/route";
import * as departmentRoute from "@/app/api/orgs/[orgId]/departments/[departmentId]/route";
import * as agentsRoute from "@/app/api/orgs/[orgId]/agents/route";
import * as agentRoute from "@/app/api/orgs/[orgId]/agents/[agentId]/route";
import * as overviewRoute from "@/app/api/orgs/[orgId]/overview/route";
import * as usageRoute from "@/app/api/orgs/[orgId]/usage/route";
import * as threadsRoute from "@/app/api/orgs/[orgId]/conversations/route";
import * as messagesRoute from "@/app/api/orgs/[orgId]/conversations/[threadId]/messages/route";
import * as runsRoute from "@/app/api/orgs/[orgId]/runs/route";
import * as approvalsRoute from "@/app/api/orgs/[orgId]/approvals/route";
import * as decideRoute from "@/app/api/orgs/[orgId]/approvals/[approvalId]/decide/route";
import { describePage } from "@/lib/conversation/service";
import { call, readSse, signOut } from "../support/http";

const data = <T,>(res: { body: unknown }) => (res.body as { data: T }).data;
let orgId = "";

beforeAll(async () => {
  await resetDb();
  resetCircuits();
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("AGENTS_PAUSED", "");
  vi.stubEnv("MODEL_RETRY_BASE_MS", "0");
  vi.stubEnv("RATE_LIMITS", "off");
  setModelTransport(scriptedTransport());
  signOut();
  await call(guestRoute.POST, { body: { displayName: "Grace", email: "grace@core.test" } });
  orgId = companySchema.parse(data(await call(companiesRoute.POST, { body: { name: "Core Co" } }))).id;
  await call(setupRoute.POST, { params: { orgId }, body: { description: "A company that tests the core routes thoroughly." } });
}, 60_000);

afterAll(() => {
  setModelTransport(null);
  vi.unstubAllEnvs();
});

describe("company", () => {
  it("reads and updates the company", async () => {
    const company = companySchema.parse(data(await call(companyRoute.GET, { params: { orgId } })));
    expect(company).toMatchObject({ name: "Core Co", status: "active", role: "owner" });
    expect(company.businessPlanArtifactId).toBeTruthy();
    const updated = companySchema.parse(data(await call(companyRoute.PATCH, { method: "PATCH", params: { orgId }, body: { stage: "launched" } })));
    expect(updated.stage).toBe("launched");
    expect((await call(companyRoute.PATCH, { method: "PATCH", params: { orgId }, body: { name: "x" } })).status).toBe(422);
  });

  it("refuses setup input that is too short", async () => {
    expect((await call(setupRoute.POST, { params: { orgId }, body: { description: "short" } })).status).toBe(422);
  });
});

describe("departments and agents", () => {
  it("lists eight departments with charters and updates one's model settings", async () => {
    const departments = data<unknown[]>(await call(departmentsRoute.GET, { params: { orgId } })).map((d) => departmentSchema.parse(d));
    expect(departments).toHaveLength(8);
    expect(departments.every((d) => d.mission.length > 10 && d.deliverables.length > 0 && d.agents.length === 1)).toBe(true);

    const updated = departmentSchema.parse(
      data(await call(departmentRoute.PATCH, { method: "PATCH", params: { orgId, departmentId: "legal" }, body: { modelTier: "planner", effort: "high", maxTurns: 8 } }))
    );
    expect(updated.settings).toMatchObject({ modelTier: "planner", effort: "high", maxTurns: 8 });
    expect((await call(departmentRoute.PATCH, { method: "PATCH", params: { orgId, departmentId: "legal" }, body: { effort: "extreme" } })).status).toBe(422);
    expect((await call(departmentRoute.GET, { params: { orgId, departmentId: "nope" } })).status).toBe(404);
  });

  it("lists agents with their tools and changes an agent's mode", async () => {
    const agents = data<unknown[]>(await call(agentsRoute.GET, { params: { orgId } })).map((a) => agentSchema.parse(a));
    const sales = agents.find((a) => a.slug === "sales-default")!;
    expect(sales.tools.find((t) => t.name === "email_send")?.risk).toBe("external_comms");
    const changed = agentSchema.parse(data(await call(agentRoute.PATCH, { method: "PATCH", params: { orgId, agentId: sales.id }, body: { permissionMode: "sandbox_only" } })));
    expect(changed.permissionMode).toBe("sandbox_only");
  });
});

describe("overview and usage", () => {
  it("summarises the company", async () => {
    const overview = overviewSchema.parse(data(await call(overviewRoute.GET, { params: { orgId } })));
    expect(overview.departments).toHaveLength(8);
    expect(overview.counts.artifactsToReview).toBeGreaterThanOrEqual(1); // the business plan
    expect(overview.model.configured).toBe(true);
    const usage = usageSchema.parse(data(await call(usageRoute.GET, { params: { orgId }, query: { days: "7" } })));
    expect(usage.byDay).toHaveLength(7);
    expect(usage.totalCents).toBeGreaterThan(0); // setup's business plan call
    expect((await call(usageRoute.GET, { params: { orgId }, query: { days: "900" } })).status).toBe(422);
  });
});

describe("conversations", () => {
  it("streams a reply from the model and starts work from /run", async () => {
    const thread = threadSchema.parse(data(await call(threadsRoute.POST, { params: { orgId }, body: {} })));
    const res = await call(messagesRoute.POST, { params: { orgId, threadId: thread.id }, body: { body: "What should we do this week?" } });
    expect(res.status).toBe(200);
    const events = (await readSse(res.raw, (all) => all.some((e) => e.data.type === "end"))).map((e) => conversationStreamMessageSchema.parse(e.data));
    expect(events[0]!.type).toBe("user_message");
    expect(events.some((e) => e.type === "delta")).toBe(true);
    expect(events.find((e) => e.type === "message")).toBeTruthy();

    const run = await call(messagesRoute.POST, { params: { orgId, threadId: thread.id }, body: { body: "/run marketing Draft three taglines" } });
    const runEvents = (await readSse(run.raw, (all) => all.some((e) => e.data.type === "end"))).map((e) => conversationStreamMessageSchema.parse(e.data));
    const reply = runEvents.find((e) => e.type === "message") as { message: { runId: string | null } };
    expect(reply.message.runId).toBeTruthy();

    const messages = data<unknown[]>(await call(messagesRoute.GET, { params: { orgId, threadId: thread.id } })).map((m) => messageSchema.parse(m));
    expect(messages.map((m) => m.sender)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(data<unknown[]>(await call(threadsRoute.GET, { params: { orgId } }))).toHaveLength(1);
    await drainAll();
  });

  it("answers with the screen the founder has open, looked up for this company only", async () => {
    const run = await prisma.run.findFirstOrThrow({ where: { organizationId: orgId, parentRunId: null }, orderBy: { createdAt: "desc" } });
    const seen: string[] = [];
    setModelTransport(
      scriptedTransport((req) => {
        seen.push(req.system);
        return { text: "Looking at it." };
      })
    );
    try {
      const thread = threadSchema.parse(data(await call(threadsRoute.POST, { params: { orgId }, body: {} })));
      const page = { kind: "run", path: `/c/${orgId}/work/${run.id}`, entityId: run.id };
      const res = await call(messagesRoute.POST, { params: { orgId, threadId: thread.id }, body: { body: "What is this doing?", page } });
      await readSse(res.raw, (all) => all.some((e) => e.data.type === "end"));
      expect(seen.at(-1)).toContain("<current_page>");
      expect(seen.at(-1)).toContain(run.requestText.split("\n")[0]!.slice(0, 40));

      // Another company's view of this run id names the screen but reveals nothing about it.
      const otherId = companySchema.parse(data(await call(companiesRoute.POST, { body: { name: "Other Co" } }))).id;
      const foreign = await describePage(otherId, { kind: "run", path: `/c/${otherId}/work/${run.id}`, entityId: run.id });
      expect(foreign).toContain("Screen:");
      expect(foreign).not.toContain(run.requestText.split("\n")[0]!.slice(0, 40));

      // A malformed page is a validation error, not a silent drop.
      const bad = await call(messagesRoute.POST, { params: { orgId, threadId: thread.id }, body: { body: "Hi", page: { kind: "nowhere", path: "/" } } });
      expect(bad.status).toBe(422);
    } finally {
      setModelTransport(scriptedTransport());
    }
  });
});

describe("approvals inbox", () => {
  it("lists a waiting call and approves it", async () => {
    // Legal runs in review mode; archiving a file is destructive and asks first.
    const transport = scriptedTransport((req) =>
      req.turn === 0 && req.tools.includes("delete_file") ? { toolCalls: [{ name: "delete_file", input: { path: "Business Plan.md" } }] } : { text: "Done." }
    );
    setModelTransport(transport);
    await call(runsRoute.POST, { params: { orgId }, body: { department: "legal", instruction: "Archive the old plan" } });
    await drainAll();
    const inbox = data<{ items: unknown[] }>(await call(approvalsRoute.GET, { params: { orgId } })).items.map((a) => approvalSchema.parse(a));
    const pending = inbox.find((a) => a.toolName === "delete_file")!;
    expect(pending).toMatchObject({ kind: "tool", status: "pending", risk: "destructive", batchable: false });
    expect(pending.runId).toBeTruthy();

    const decided = await call(decideRoute.POST, { params: { orgId, approvalId: pending.id }, body: { action: "approve" } });
    expect(decided.status).toBe(200);
    await drainAll();
    expect((await prisma.file.findFirstOrThrow({ where: { organizationId: orgId, path: "Business Plan.md" } })).archivedAt).not.toBeNull();
    expect((await call(decideRoute.POST, { params: { orgId, approvalId: pending.id }, body: { action: "approve" } })).status).toBe(409);
    setModelTransport(scriptedTransport());
  });

  it("signs out", async () => {
    expect((await call(logoutRoute.POST, { body: {} })).status).toBe(200);
    expect((await call(overviewRoute.GET, { params: { orgId } })).status).toBe(401);
  });
});
