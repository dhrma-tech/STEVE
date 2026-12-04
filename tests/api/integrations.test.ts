/**
 * Integrations (audit F-07, F-08, F-13, F-14): the mode is derived from real credentials, sandbox actions are recorded
 * and never touch the network, nothing is fabricated on read, configured URLs must be public, and company creation
 * is rate limited.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("../support/next-headers")).nextHeadersMock);

import { prisma } from "@/lib/db/client";
import { ORG, resetDb, USER } from "@/lib/agents/testing/test-db";
import { buildToolset } from "@/lib/agents/tools/registry";
import { defaultLimits, RunBudget } from "@/lib/agents/policy/limits";
import { setOrgCredential } from "@/lib/security/vault";
import { assertPublicUrl } from "@/lib/security/outbound-url";
import type { ToolContext } from "@/lib/agents/tools/types";
import { integrationSchema } from "@/contracts/domain";
import * as listRoute from "@/app/api/orgs/[orgId]/integrations/route";
import * as connectRoute from "@/app/api/orgs/[orgId]/integrations/[provider]/connect/route";
import * as checkRoute from "@/app/api/orgs/[orgId]/integrations/[provider]/check/route";
import * as companiesRoute from "@/app/api/orgs/route";
import { call, signInAs } from "../support/http";

const ctx: ToolContext = {
  orgId: ORG,
  agentId: "agent_sales",
  sessionId: "session_1",
  skillKeys: ["email-outbound", "stripe-billing"],
  scope: { tree: { rootRunId: "r", rootSessionId: "session_1", budget: new RunBudget(defaultLimits()), grants: new Set() }, depth: 0, callChain: [], mode: "review_required" }
};
const tool = (name: string) => buildToolset(ctx.skillKeys).find((t) => t.definition.name === name)!;
const data = <T,>(res: { body: unknown }) => (res.body as { data: T }).data;

beforeEach(async () => {
  await resetDb();
  await prisma.membership.create({ data: { organizationId: ORG, userId: USER, role: "owner" } });
  signInAs(USER);
  vi.stubEnv("RATE_LIMITS", "off");
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("STRIPE_SECRET_KEY", "");
  vi.stubEnv("INTEGRATIONS_SANDBOX", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("integration modes", () => {
  it("records a sandbox action, labelled as such, and never calls the provider when there are no credentials", async () => {
    const network = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", network);
    const output = await tool("email_send").execute({ to: "lead@prospect.example", subject: "Hello", body: "Hi there" }, ctx);
    expect(output).toMatch(/^\[sandbox\] Recorded, not sent: Send an email to lead@prospect\.example/);
    expect(network).not.toHaveBeenCalled();
    const event = await prisma.integrationEvent.findFirstOrThrow({ where: { organizationId: ORG } });
    expect(event).toMatchObject({ eventType: "sandbox.email_send", status: "sandbox_recorded" });
    expect(JSON.parse(event.payloadJson!)).toMatchObject({ tool: "email_send", sessionId: "session_1" });

    const read = await tool("stripe_list_products").execute({}, ctx);
    expect(read).toMatch(/^\[sandbox\] Stripe is not connected/);
  });

  it("answers 'not configured' in production unless sandbox mode is turned on", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "x".repeat(40));
    expect(await tool("email_send").execute({ to: "a@b.example", subject: "s", body: "b" }, ctx)).toMatch(/not configured/i);
    expect(await prisma.integrationEvent.count()).toBe(0);
    vi.stubEnv("INTEGRATIONS_SANDBOX", "on");
    expect(await tool("email_send").execute({ to: "a@b.example", subject: "s", body: "b" }, ctx)).toMatch(/^\[sandbox\]/);
  });

  it("calls the real API with the company's own key, and logs the outside action", async () => {
    await setOrgCredential({ orgId: ORG, provider: "email", field: "apiKey", value: "re_live_123", integrationId: null, userId: USER });
    const network = vi.fn(async () => new Response(JSON.stringify({ id: "email_1" }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", network);
    const output = await tool("email_send").execute({ to: "a@b.example", subject: "s", body: "b" }, ctx);
    expect(output).toContain("Email sent (ID: email_1)");
    expect(network).toHaveBeenCalledOnce();
    expect(await prisma.integrationEvent.findFirstOrThrow()).toMatchObject({ eventType: "action.email_send", status: "completed" });
  });
});

describe("integrations API", () => {
  it("lists every integration with a derived mode and invents nothing", async () => {
    const res = await call(listRoute.GET, { method: "GET", params: { orgId: ORG } });
    expect(res.status).toBe(200);
    const body = data<{ sandboxEnabled: boolean; integrations: unknown[] }>(res);
    expect(body.sandboxEnabled).toBe(true);
    const integrations = body.integrations.map((i) => integrationSchema.parse(i));
    expect(integrations.map((i) => i.provider)).toEqual(["github", "vercel", "supabase", "stripe", "postiz", "email", "apify", "support", "posthog", "sentry"]);
    expect(integrations.every((i) => i.mode === "sandbox")).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/cofounder|example\.|sandbox-/);
    expect(await prisma.integration.count()).toBe(0); // reading creates nothing
  });

  it("stores credentials without ever returning them, and goes live", async () => {
    const res = await call(connectRoute.POST, { params: { orgId: ORG, provider: "stripe" }, body: { credentials: { secretKey: "sk_test_secret_value" } } });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("sk_test_secret_value");
    const integration = integrationSchema.parse(data(res));
    expect(integration.mode).toBe("live");
    expect(integration.credentials[0]).toMatchObject({ field: "secretKey", stored: true });
  });

  it("checks live credentials against the provider and reports a failure", async () => {
    await call(connectRoute.POST, { params: { orgId: ORG, provider: "stripe" }, body: { credentials: { secretKey: "sk_test_bad" } } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"error":{"message":"Invalid API Key"}}', { status: 401 })));
    const res = await call(checkRoute.POST, { params: { orgId: ORG, provider: "stripe" }, body: {} });
    expect(res.status).toBe(200);
    const integration = integrationSchema.parse(data(res));
    expect(integration.lastCheck).toMatchObject({ ok: false });
    expect(integration.lastCheck!.message).toMatch(/401/);
  });

  it("refuses unknown fields and private URLs", async () => {
    expect((await call(connectRoute.POST, { params: { orgId: ORG, provider: "email" }, body: { credentials: { password: "x" } } })).status).toBe(422);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "x".repeat(40));
    signInAs(USER); // re-signed with the production secret
    const res = await call(connectRoute.POST, { params: { orgId: ORG, provider: "postiz" }, body: { settings: { apiUrl: "https://169.254.169.254/latest/meta-data" } } });
    expect(res.status).toBe(422);
  });
});

describe("outbound URL guard", () => {
  const prod = { NODE_ENV: "production" } as NodeJS.ProcessEnv;
  it("accepts public https hosts and refuses internal ones", async () => {
    await expect(assertPublicUrl("https://hooks.example.org/x", { env: prod, resolve: async () => ["93.184.216.34"] })).resolves.toBeInstanceOf(URL);
    for (const [url, ip] of [
      ["https://internal.corp/x", "10.1.2.3"],
      ["https://metadata.cloud/x", "169.254.169.254"],
      ["https://v6.local-ish/x", "fd00::1"],
      ["https://mapped/x", "::ffff:127.0.0.1"]
    ] as const) {
      await expect(assertPublicUrl(url, { env: prod, resolve: async () => [ip] }), url).rejects.toThrow(/public address/);
    }
    await expect(assertPublicUrl("http://hooks.example.org/x", { env: prod })).rejects.toThrow(/https/);
    await expect(assertPublicUrl("https://user:pw@hooks.example.org/x", { env: prod, resolve: async () => ["93.184.216.34"] })).rejects.toThrow(/user name/);
    await expect(assertPublicUrl("https://localhost/x", { env: prod })).rejects.toThrow(/public address/);
  });
});

describe("company creation", () => {
  it("is rate limited per person", async () => {
    vi.stubEnv("RATE_LIMITS", "");
    vi.stubEnv("RATE_LIMIT_COMPANY_CREATE", "2/3600");
    expect((await call(companiesRoute.POST, { body: { name: "One Co" } })).status).toBe(201);
    expect((await call(companiesRoute.POST, { body: { name: "Two Co" } })).status).toBe(201);
    expect((await call(companiesRoute.POST, { body: { name: "Three Co" } })).status).toBe(429);
  });
});
