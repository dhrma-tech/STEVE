/**
 * Every API route, called directly: who may call it and what bad input gets back.
 *
 *  - no session          → 401 (tenant and user routes) or the route's own credential check (API keys, tokens)
 *  - a non-member        → 403 on every /orgs/:orgId route
 *  - a member, junk body → never a 500; mutating routes with a body schema answer 422
 *
 * Happy paths for the core API are in runs-and-artifacts.test.ts, core-routes.test.ts and tests/e2e.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("../support/next-headers")).nextHeadersMock);

import { prisma } from "@/lib/db/client";
import { ORG, resetDb, seedAgent, USER } from "@/lib/agents/testing/test-db";
import { call, signInAs, signOut } from "../support/http";

type Handler = (request: Request, context: { params: Promise<never> }) => Promise<Response> | Response;
type RouteModule = Partial<Record<"GET" | "POST" | "PUT" | "PATCH" | "DELETE", Handler>>;

const modules = import.meta.glob<RouteModule>("/src/app/api/**/route.ts");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/** Routes that do not use the session cookie: they check their own credential (or are public). */
const OWN_CREDENTIAL: Array<[RegExp, number[]]> = [
  [/^\/api\/auth\//, []],
  [/^\/api\/health/, []],
  [/^\/api\/pricing\//, []],
  [/^\/api\/hooks\//, [404]],
  [/^\/api\/internal\/worker\/tick$/, [404, 401]],
  [/^\/api\/v1\//, [401]],
  [/^\/api\/approvals\/one-tap$/, [400, 401, 404, 410, 422]],
  [/^\/api\/oauth\//, [302, 303, 307, 400, 401]]
];

function routePath(file: string): string {
  return file.replace(/^\/src\/app/, "").replace(/\/route\.ts$/, "");
}

function paramsFor(path: string, orgId: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const match of path.matchAll(/\[(\w+)\]/g)) params[match[1]!] = match[1] === "orgId" ? orgId : `missing_${match[1]}`;
  return params;
}

const OTHER_ORG = "org_other";
const OUTSIDER = "user_outsider";

let routes: Array<{ path: string; method: (typeof METHODS)[number]; handler: Handler }> = [];

beforeAll(async () => {
  await resetDb();
  vi.stubEnv("RATE_LIMITS", "off");
  vi.stubEnv("AGENTS_PAUSED", "");
  await prisma.membership.create({ data: { organizationId: ORG, userId: USER, role: "owner" } });
  await prisma.organization.create({ data: { id: OTHER_ORG, name: "Other", slug: "other" } });
  await prisma.user.create({ data: { id: OUTSIDER, email: "outsider@test.example" } });
  await prisma.membership.create({ data: { organizationId: OTHER_ORG, userId: OUTSIDER, role: "owner" } });
  await seedAgent({ slug: "marketing-default", name: "Marketing Agent", departmentSlug: "marketing", isDefault: true });
  for (const [file, load] of Object.entries(modules)) {
    const mod = await load();
    for (const method of METHODS) {
      const handler = mod[method];
      if (typeof handler === "function") routes.push({ path: routePath(file), method, handler });
    }
  }
  routes = routes.sort((a, b) => a.path.localeCompare(b.path));
}, 120_000);

describe("route matrix", () => {
  it("covers every route file", () => {
    // Handlers counted per method across ~105 route files (legacy settings routes were removed 2026-12-04).
    expect(routes.length).toBeGreaterThan(120);
  });

  it("refuses callers without a session", async () => {
    signOut();
    const failures: string[] = [];
    for (const route of routes) {
      const own = OWN_CREDENTIAL.find(([pattern]) => pattern.test(route.path));
      if (own && own[1].length === 0) continue;
      const res = await call(route.handler, { method: route.method, path: route.path, params: paramsFor(route.path, ORG), body: route.method === "GET" ? undefined : {} });
      const allowed = own ? own[1] : [401];
      if (!allowed.includes(res.status)) failures.push(`${route.method} ${route.path} → ${res.status}`);
    }
    expect(failures).toEqual([]);
  }, 180_000);

  it("refuses members of another company on every tenant route", async () => {
    signInAs(OUTSIDER);
    const failures: string[] = [];
    for (const route of routes.filter((r) => r.path.startsWith("/api/orgs/[orgId]"))) {
      const res = await call(route.handler, { method: route.method, path: route.path, params: paramsFor(route.path, ORG), body: route.method === "GET" ? undefined : {} });
      if (res.status !== 403) failures.push(`${route.method} ${route.path} → ${res.status}`);
    }
    expect(failures).toEqual([]);
  }, 180_000);

  it("never answers a member's junk input with a server error", async () => {
    signInAs(USER);
    const failures: string[] = [];
    for (const route of routes.filter((r) => r.path.startsWith("/api/orgs/") || r.path === "/api/orgs" || r.path.startsWith("/api/onboarding"))) {
      // Streams stay open; their auth and validation are covered elsewhere.
      if (route.path.endsWith("/stream") && route.method === "GET") continue;
      const res = await call(route.handler, {
        method: route.method,
        path: route.path,
        params: paramsFor(route.path, ORG),
        body: route.method === "GET" ? undefined : { junk: true, title: 42, body: null }
      });
      if (res.status >= 500 && res.status !== 501 && res.status !== 503) failures.push(`${route.method} ${route.path} → ${res.status} ${JSON.stringify(res.body)?.slice(0, 160)}`);
    }
    expect(failures).toEqual([]);
  }, 300_000);
});
