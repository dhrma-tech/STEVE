import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("../support/next-headers")).nextHeadersMock);
vi.mock("@anthropic-ai/sdk", async () => (await import("@/lib/agents/testing/scripted-anthropic")).anthropicModuleMock);

import { prisma } from "@/lib/db/client";
import { scriptedModel } from "@/lib/agents/testing/scripted-anthropic";
import { drainAll, ORG, resetDb, seedAgent, USER } from "@/lib/agents/testing/test-db";
import { resetCircuits } from "@/lib/agents/engine/models";
import { artifactDetailSchema, artifactSchema, runDetailSchema, runSummarySchema, storedRunEventSchema } from "@/contracts/domain";
import { pageSchema } from "@/contracts/common";
import { runStreamMessageSchema } from "@/contracts/streams";
import * as runsRoute from "@/app/api/orgs/[orgId]/runs/route";
import * as runRoute from "@/app/api/orgs/[orgId]/runs/[runId]/route";
import * as eventsRoute from "@/app/api/orgs/[orgId]/runs/[runId]/events/route";
import * as streamRoute from "@/app/api/orgs/[orgId]/runs/[runId]/stream/route";
import * as cancelRoute from "@/app/api/orgs/[orgId]/runs/[runId]/cancel/route";
import * as artifactsRoute from "@/app/api/orgs/[orgId]/artifacts/route";
import * as artifactRoute from "@/app/api/orgs/[orgId]/artifacts/[artifactId]/route";
import * as reviewRoute from "@/app/api/orgs/[orgId]/artifacts/[artifactId]/review/route";
import { call, readSse, signInAs, signOut } from "../support/http";

const params = { orgId: ORG };

beforeEach(async () => {
  await resetDb();
  resetCircuits();
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("AGENTS_PAUSED", "");
  vi.stubEnv("MODEL_RETRY_BASE_MS", "0");
  vi.stubEnv("RATE_LIMITS", "off");
  await prisma.membership.create({ data: { organizationId: ORG, userId: USER, role: "owner" } });
  await seedAgent({ slug: "marketing-default", name: "Marketing Agent", departmentSlug: "marketing", isDefault: true, permissionMode: "review_required" });
  signInAs(USER);
});
afterEach(() => {
  vi.unstubAllEnvs();
  signOut();
});

describe("runs API", () => {
  it("starts work for a department, persists the file it writes, and exposes run, events, stream and artifacts", async () => {
    scriptedModel.load([
      { toolCalls: [{ name: "write_file", input: { path: "marketing/launch-post.md", content: "# Launch\nWe ship today.", summary: "Launch post" } }] },
      { text: "Wrote the launch post at marketing/launch-post.md." }
    ]);

    const started = await call(runsRoute.POST, { params, body: { department: "marketing", instruction: "Write our launch post" } });
    expect(started.status).toBe(201);
    const run = runSummarySchema.parse((started.body as { data: unknown }).data);
    expect(run).toMatchObject({ status: "queued", department: { slug: "marketing" }, title: "Write our launch post" });

    await drainAll();

    // The file lives in the workspace, versioned.
    const file = await prisma.file.findFirstOrThrow({ where: { organizationId: ORG, path: "marketing/launch-post.md" } });
    expect(file.contentText).toBe("# Launch\nWe ship today.");
    expect(await prisma.fileVersion.count({ where: { fileId: file.id } })).toBe(1);

    // Run detail matches the contract and shows the tool call and both artifacts (the document and the report).
    const detail = runDetailSchema.parse((await call(runRoute.GET, { params: { ...params, runId: run.id } })).body!.data);
    expect(detail.status).toBe("completed");
    expect(detail.toolCallList).toEqual([expect.objectContaining({ tool: "write_file", status: "succeeded", risk: "write_internal" })]);
    expect(detail.artifacts.map((a) => a.kind).sort()).toEqual(["document", "report"]);
    expect(detail.canCancel).toBe(false);

    // Event log page and resume.
    const page = (await call(eventsRoute.GET, { params: { ...params, runId: run.id }, query: { after: "0" } })).body!.data as {
      events: unknown[];
      lastSeq: number;
      hasMore: boolean;
    };
    const events = page.events.map((e) => storedRunEventSchema.parse(e));
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(events.filter((e) => e.event.type === "status").map((e) => (e.event as { status: string }).status)).toEqual(["running", "completed"]);
    expect(page.hasMore).toBe(false);

    // The stream replays after a cursor and ends.
    const res = await call(streamRoute.GET, { params: { ...params, runId: run.id }, headers: { "last-event-id": "2" } });
    const messages = (await readSse(res.raw, (all) => all.some((m) => m.data.type === "end"))).map((m) => runStreamMessageSchema.parse(m.data));
    expect(messages[0]).toMatchObject({ type: "connected" });
    const streamed = messages.filter((m) => m.type === "event").map((m) => (m as { seq: number }).seq);
    expect(streamed[0]).toBe(3);
    expect(streamed.at(-1)).toBe(page.lastSeq);
    expect(messages.at(-1)).toMatchObject({ type: "end", status: "completed" });

    // List with filters and pagination.
    const list = pageSchema(runSummarySchema).parse((await call(runsRoute.GET, { params, query: { state: "finished", limit: "1" } })).body!.data);
    expect(list.items).toHaveLength(1);
    expect(list.nextCursor).toBeNull();

    // Artifacts: list, open with content, accept.
    const artifacts = pageSchema(artifactSchema).parse((await call(artifactsRoute.GET, { params, query: { reviewStatus: "pending_review" } })).body!.data);
    const doc = artifacts.items.find((a) => a.kind === "document")!;
    expect(doc).toMatchObject({ title: "marketing/launch-post.md", summary: "Launch post", department: { slug: "marketing" }, version: 1 });
    const opened = artifactDetailSchema.parse((await call(artifactRoute.GET, { params: { ...params, artifactId: doc.id } })).body!.data);
    expect(opened.content).toBe("# Launch\nWe ship today.");
    const accepted = await call(reviewRoute.POST, { params: { ...params, artifactId: doc.id }, body: { decision: "accept" } });
    expect(accepted.status).toBe(200);
    expect((accepted.body!.data as { artifact: { reviewStatus: string } }).artifact.reviewStatus).toBe("accepted");
  });

  it("request changes starts a follow-up run that updates the same file as a new version", async () => {
    scriptedModel.load([
      { toolCalls: [{ name: "write_file", input: { path: "marketing/tagline.md", content: "Fast." } }] },
      { text: "Done." },
      { toolCalls: [{ name: "write_file", input: { path: "marketing/tagline.md", content: "Fast and calm." } }] },
      { text: "Updated." }
    ]);
    const started = await call(runsRoute.POST, { params, body: { department: "marketing", instruction: "Write a tagline" } });
    await drainAll();
    const runId = (started.body!.data as { id: string }).id;
    const doc = (await prisma.artifact.findFirstOrThrow({ where: { runId, kind: "document" } }));

    const review = await call(reviewRoute.POST, { params: { ...params, artifactId: doc.id }, body: { decision: "request_changes", note: "Make it warmer." } });
    expect(review.status).toBe(200);
    const followUpRunId = (review.body!.data as { followUpRunId: string }).followUpRunId;
    expect(followUpRunId).toBeTruthy();
    await drainAll();

    const file = await prisma.file.findFirstOrThrow({ where: { organizationId: ORG, path: "marketing/tagline.md" } });
    expect(file.contentText).toBe("Fast and calm.");
    expect(await prisma.fileVersion.count({ where: { fileId: file.id } })).toBe(2);
    expect((await prisma.run.findUniqueOrThrow({ where: { id: followUpRunId } })).requestText).toContain("Make it warmer.");
    // The new run's write is a new artifact for that run, waiting for review.
    expect(await prisma.artifact.count({ where: { fileId: file.id, reviewStatus: "pending_review" } })).toBe(1);
  });

  it("validates, authorizes and reports missing runs with the error envelope", async () => {
    const invalid = await call(runsRoute.POST, { params, body: { instruction: "" } });
    expect(invalid.status).toBe(422);
    expect(invalid.body!.error!.code).toBe("VALIDATION_ERROR");

    const missing = await call(runRoute.GET, { params: { ...params, runId: "nope" } });
    expect(missing.status).toBe(404);

    await prisma.membership.update({ where: { organizationId_userId: { organizationId: ORG, userId: USER } }, data: { role: "viewer" } });
    const viewer = await call(runsRoute.POST, { params, body: { department: "marketing", instruction: "x" } });
    expect(viewer.status).toBe(403);

    signOut();
    expect((await call(runsRoute.GET, { params })).status).toBe(401);
  });

  it("cancels a run that waits for approval", async () => {
    scriptedModel.load([{ toolCalls: [{ name: "delete_file", input: { path: "x.md" } }] }]);
    const started = await call(runsRoute.POST, { params, body: { department: "marketing", instruction: "Clean up" } });
    await drainAll();
    const runId = (started.body!.data as { id: string }).id;
    const waiting = runSummarySchema.parse((await call(runRoute.GET, { params: { ...params, runId } })).body!.data);
    expect(waiting).toMatchObject({ status: "waiting_approval", waitingFor: "approval", pendingApprovals: 1 });

    const cancelled = await call(cancelRoute.POST, { params: { ...params, runId } });
    expect(cancelled.status).toBe(200);
    expect((cancelled.body!.data as { status: string }).status).toBe("cancelled");
    expect((await call(cancelRoute.POST, { params: { ...params, runId } })).status).toBe(409);
  });
});
