import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("../support/next-headers")).nextHeadersMock);

import { prisma } from "@/lib/db/client";
import { getSession, signPayload, verifyPayload } from "@/lib/auth/session";
import { GET as sessionRoute } from "@/app/api/auth/session/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { checkEnv, envIssues, EnvError } from "@/lib/config/env";
import { routeError } from "@/lib/api/route-errors";
import { parseJson } from "@/lib/api/http";
import { z } from "zod";
import { call, signInAs, signOut } from "../support/http";
import { resetDb, USER } from "@/lib/agents/testing/test-db";

const DAY = 24 * 60 * 60 * 1000;

describe("session cookies", () => {
  beforeEach(async () => {
    await resetDb();
    signOut();
  });

  it("accepts a fresh cookie and rejects one older than 30 days even if the browser kept it", async () => {
    expect(verifyPayload(signPayload({ userId: USER, issuedAt: Date.now() }))).not.toBeNull();
    expect(verifyPayload(signPayload({ userId: USER, issuedAt: Date.now() - 31 * DAY }))).toBeNull();
    signInAs(USER, Date.now() - 31 * DAY);
    expect((await getSession()).user).toBeNull();
  });

  it("rejects a tampered cookie", () => {
    const cookie = signPayload({ userId: USER, issuedAt: Date.now() });
    const [encoded, signature] = cookie.split(".");
    const forged = Buffer.from(JSON.stringify({ userId: "someone_else", issuedAt: Date.now() })).toString("base64url");
    expect(verifyPayload(`${forged}.${signature}`)).toBeNull();
    // Change the first character to a different one (a fixed "x" fails 1 time in 64, when the signature starts with x).
    expect(verifyPayload(`${encoded}.${signature![0] === "A" ? "B" : "A"}${signature!.slice(1)}`)).toBeNull();
  });

  it("logout everywhere revokes every cookie issued before it", async () => {
    signInAs(USER, Date.now() - 1000);
    const otherDevice = signPayload({ userId: USER, issuedAt: Date.now() - 1000 });
    expect((await call(sessionRoute)).status).toBe(200);
    expect((await getSession()).user?.id).toBe(USER);

    const res = await call(logoutRoute, { body: { everywhere: true } });
    expect(res.status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: USER } })).sessionsValidAfter).not.toBeNull();

    // The other device's cookie is still validly signed but issued before the revocation.
    expect(verifyPayload(otherDevice)).not.toBeNull();
    signInAs(USER, Date.now() - 1000);
    expect((await getSession()).user).toBeNull();
    // A new sign-in works again.
    signInAs(USER, Date.now() + 10);
    expect((await getSession()).user?.id).toBe(USER);
  });
});

describe("environment check", () => {
  it("passes a minimal development environment", () => {
    expect(envIssues({ NODE_ENV: "development" })).toEqual([]);
  });

  it("lists every missing production setting and throws in production", () => {
    const env = { NODE_ENV: "production", AUTH_SECRET: "short" } as NodeJS.ProcessEnv;
    const variables = envIssues(env).map((issue) => issue.variable).sort();
    expect(variables).toEqual(["ANTHROPIC_API_KEY", "AUTH_SECRET", "DATABASE_URL", "NEXT_PUBLIC_APP_URL"]);
    expect(() => checkEnv(env)).toThrow(EnvError);
  });

  it("rejects malformed values and the demo model in production", () => {
    const env = {
      NODE_ENV: "production",
      DATABASE_URL: "mysql://x",
      NEXT_PUBLIC_APP_URL: "https://steve.example",
      AUTH_SECRET: "a".repeat(40),
      ANTHROPIC_API_KEY: "k",
      AGENT_WORKER: "sometimes",
      AGENT_MAX_STEPS: "-3",
      DEMO_MODEL: "scripted"
    } as NodeJS.ProcessEnv;
    const variables = envIssues(env).map((issue) => issue.variable).sort();
    expect(variables).toEqual(["AGENT_MAX_STEPS", "AGENT_WORKER", "DATABASE_URL", "DEMO_MODEL"]);
  });

  it("only warns outside production", () => {
    const warn = vi.fn();
    expect(checkEnv({ NODE_ENV: "development", AGENT_QUEUE: "redis" } as NodeJS.ProcessEnv, warn)).toHaveLength(1);
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe("error envelope", () => {
  it("returns 422 with field errors for an invalid body", async () => {
    const request = new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ title: "" }) });
    const error = await parseJson(request, z.object({ title: z.string().min(1) })).catch((e: unknown) => e);
    const res = await routeError(error);
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { code: string; details: { fieldErrors: Record<string, string[]> } } };
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(body.error.details.fieldErrors)).toEqual(["title"]);
  });

  it("hides unexpected error messages in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const res = await routeError(new Error("connection string postgres://secret@host"));
      expect(res.status).toBe(500);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("INTERNAL");
      expect(body.error.message).not.toContain("secret");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
