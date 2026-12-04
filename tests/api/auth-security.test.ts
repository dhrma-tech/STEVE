/**
 * Account security of the sign-in paths (audit F-01, F-02, F-06): an email typed into a form never opens someone
 * else's account, a server without GitHub OAuth signs nobody in through the GitHub route, and a GitHub identity never
 * inherits a guest account made with its email.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("../support/next-headers")).nextHeadersMock);

import { prisma } from "@/lib/db/client";
import { POST as guestSignIn } from "@/app/api/auth/sandbox-login/route";
import { GET as githubStart } from "@/app/api/auth/github/route";
import { findOrCreateGitHubUser } from "@/lib/auth/github-provider";
import { destinationForSession } from "@/lib/auth/session";
import { safeNext } from "@/lib/client/redirect";
import { cookieJar } from "../support/next-headers";
import { call, sessionCookie, signOut } from "../support/http";
import { resetDb } from "@/lib/agents/testing/test-db";

beforeEach(async () => {
  await resetDb();
  signOut();
  vi.stubEnv("RATE_LIMITS", "off");
});

describe("guest sign-in", () => {
  it("refuses the email of an account that signs in with GitHub, and leaves that account untouched", async () => {
    await prisma.user.create({ data: { id: "gh_user", email: "ceo@victim.example", githubId: "42", isSandbox: false, name: "CEO" } });
    const res = await call(guestSignIn, { body: { displayName: "Attacker", email: "CEO@victim.example" } });
    expect(res.status).toBe(409);
    expect(sessionCookie()).toBeUndefined();
    const user = await prisma.user.findUniqueOrThrow({ where: { id: "gh_user" } });
    expect(user.isSandbox).toBe(false);
    expect(user.name).toBe("CEO");
  });

  it("in production, resumes a guest workspace only from the browser that holds its device token", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "x".repeat(40));
    try {
      const first = await call(guestSignIn, { body: { displayName: "Ada", email: "ada@guest.example" } });
      expect(first.status).toBe(200);
      const device = cookieJar.get("steve_guest");
      expect(device).toBeTruthy();

      // Another browser (no device token) typing the same email is refused.
      cookieJar.clear();
      const other = await call(guestSignIn, { body: { displayName: "Mallory", email: "ada@guest.example" } });
      expect(other.status).toBe(409);
      expect(sessionCookie()).toBeUndefined();

      // A forged token is refused too.
      cookieJar.set("steve_guest", `${Buffer.from((await prisma.user.findUniqueOrThrow({ where: { email: "ada@guest.example" } })).id).toString("base64url")}.forged`);
      expect((await call(guestSignIn, { body: { displayName: "Mallory", email: "ada@guest.example" } })).status).toBe(409);

      // The same browser comes back.
      cookieJar.clear();
      cookieJar.set("steve_guest", device!);
      const again = await call(guestSignIn, { body: { displayName: "Ada", email: "ada@guest.example" } });
      expect(again.status).toBe(200);
      expect(sessionCookie()).toBeTruthy();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("GitHub sign-in", () => {
  it("signs nobody in when no OAuth app is configured", async () => {
    vi.stubEnv("GITHUB_CLIENT_ID", "");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "");
    const res = await call(githubStart, { method: "GET" });
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/sign-in?error=github_not_configured");
    expect(sessionCookie()).toBeUndefined();
    expect(await prisma.user.count()).toBe(1); // only the fixture user from resetDb
  });

  it("never merges a guest account made with the same email into the GitHub identity", async () => {
    const guest = await prisma.user.create({ data: { email: "founder@co.example", isSandbox: true, name: "Guest" } });
    const user = await findOrCreateGitHubUser({ githubId: "777", email: "founder@co.example", displayName: "Founder", avatarUrl: null });
    expect(user.id).not.toBe(guest.id);
    expect(user.email).toBe("founder@co.example");
    expect(user.isSandbox).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: guest.id } })).email).toBeNull();
    // Signing in again finds the same GitHub user.
    expect((await findOrCreateGitHubUser({ githubId: "777", email: "founder@co.example", displayName: "Founder", avatarUrl: null })).id).toBe(user.id);
  });

  it("lands on pages that exist", () => {
    expect(destinationForSession({ user: null, organizations: [], activeOrgId: null })).toBe("/sign-in");
    const user = { id: "u", email: null, preferredName: null, avatarUrl: null, onboardingStatus: "not_started", isSandbox: false };
    expect(destinationForSession({ user, organizations: [], activeOrgId: null })).toBe("/start");
    const org = { id: "o1", name: "Co", slug: "co", role: "owner", status: "active", designOnboardingStatus: "pending" };
    expect(destinationForSession({ user, organizations: [org], activeOrgId: "o1" })).toBe("/c/o1");
    expect(destinationForSession({ user, organizations: [{ ...org, status: "draft" }], activeOrgId: "o1" })).toBe("/start?company=o1");
  });
});

describe("sign-in redirect target", () => {
  it("keeps same-site paths and drops everything that could leave the site", () => {
    expect(safeNext("/c/abc/inbox?x=1")).toBe("/c/abc/inbox?x=1");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/\\/evil.example", "javascript:alert(1)", "/c\u0000x", null, ""]) {
      expect(safeNext(bad)).toBeNull();
    }
  });
});
