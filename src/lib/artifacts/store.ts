import type { Artifact as ArtifactRow, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import { appendEvent } from "@/lib/agents/engine/run-store";
import { parseStoredHandoff } from "@/lib/agents/engine/handoff";
import type { ArtifactKind, ArtifactReviewStatus } from "@/contracts/domain";
import { log } from "@/lib/observability/log";

/**
 * Artifacts: the typed outputs of agent work that a person opens and reviews. Registered by the engine (files an
 * agent writes, the final report of a run, outside results a run hands back) and reviewed through the API.
 *
 * Registration is idempotent through `dedupeKey`, so a retried step or a resumed run never duplicates an artifact.
 */

export type RegisterArtifactInput = {
  orgId: string;
  kind: ArtifactKind;
  title: string;
  summary?: string | null;
  contentText?: string | null;
  ref?: string | null;
  fileId?: string | null;
  runId?: string | null;
  rootRunId?: string | null;
  taskId?: string | null;
  planId?: string | null;
  departmentId?: string | null;
  agentId?: string | null;
  reviewStatus?: ArtifactReviewStatus;
  dedupeKey: string;
};

const MAX_TITLE = 200;
const MAX_SUMMARY = 600;

function clip(text: string | null | undefined, max: number): string | null {
  if (!text) return null;
  const clean = text.trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** Create the artifact, or refresh it when the same dedupe key comes again (a file written twice in one run). */
export async function registerArtifact(input: RegisterArtifactInput): Promise<ArtifactRow> {
  const data = {
    kind: input.kind,
    title: clip(input.title, MAX_TITLE) ?? "Untitled",
    summary: clip(input.summary, MAX_SUMMARY),
    contentText: input.contentText ?? null,
    ref: input.ref ?? null,
    fileId: input.fileId ?? null,
    runId: input.runId ?? null,
    rootRunId: input.rootRunId ?? null,
    taskId: input.taskId ?? null,
    planId: input.planId ?? null,
    departmentId: input.departmentId ?? null,
    agentId: input.agentId ?? null
  };
  const existing = await prisma.artifact.findUnique({
    where: { organizationId_dedupeKey: { organizationId: input.orgId, dedupeKey: input.dedupeKey } }
  });
  if (existing) {
    // A new version of something already reviewed goes back to review.
    const reviewStatus = existing.reviewStatus === "not_required" ? "not_required" : (input.reviewStatus ?? "pending_review");
    return prisma.artifact.update({ where: { id: existing.id }, data: { ...data, reviewStatus } });
  }
  const created = await prisma.artifact.create({
    data: { organizationId: input.orgId, dedupeKey: input.dedupeKey, reviewStatus: input.reviewStatus ?? "pending_review", ...data }
  });
  if (created.runId) {
    await appendEvent(created.runId, { type: "artifact", artifactId: created.id, kind: created.kind as ArtifactKind, title: created.title }).catch(
      (error) => log.warn("could not record artifact event", { runId: created.runId, error })
    );
  }
  return created;
}

/** Run context an artifact inherits: root run, task, plan, agent and department. */
export async function runContext(runId: string) {
  const run = await prisma.run.findUnique({
    where: { id: runId },
    select: { id: true, organizationId: true, rootRunId: true, taskId: true, planId: true, agentId: true, kind: true, parentRunId: true }
  });
  if (!run) return null;
  const agent = await prisma.agent.findUnique({ where: { id: run.agentId }, select: { departmentId: true } });
  return { ...run, departmentId: agent?.departmentId ?? null };
}

const HANDOFF_KIND: Record<string, ArtifactKind> = {
  file: "file",
  pr: "pr",
  deployment: "deployment",
  post: "post",
  email: "email",
  link: "link",
  record: "record",
  task: "task"
};

/** Kinds of run whose final output is a report a person should read. */
const REPORTING_KINDS = new Set(["task", "plan_node", "plan_report", "delegation"]);

/**
 * Register what a finished run produced: its final report (task, plan step, plan report; a delegated run's report
 * is recorded for the trace but needs no separate review) and every outside result in its handoff.
 */
export async function registerRunArtifacts(runId: string): Promise<void> {
  const run = await prisma.run.findUnique({ where: { id: runId } });
  if (!run || run.status !== "completed") return;
  const ctx = await runContext(runId);
  if (!ctx) return;
  const base = {
    orgId: run.organizationId,
    runId: run.id,
    rootRunId: run.rootRunId,
    taskId: run.taskId,
    planId: run.planId,
    agentId: run.agentId,
    departmentId: ctx.departmentId
  };

  const handoff = parseStoredHandoff(run.resultJson);

  if (REPORTING_KINDS.has(run.kind) && (run.outputText.trim() || handoff?.summary)) {
    const task = run.taskId ? await prisma.task.findUnique({ where: { id: run.taskId }, select: { title: true } }) : null;
    const body = run.outputText.trim() || handoff?.summary || "";
    // A run that wrote documents is reviewed through those documents; its report (which mostly says where they are)
    // stays in the trace and the outputs list without asking for a second review of the same work.
    const wroteDocuments = (await prisma.artifact.count({ where: { organizationId: run.organizationId, runId: run.id, kind: "document" } })) > 0;
    await registerArtifact({
      ...base,
      kind: "report",
      title: run.kind === "plan_report" ? "Plan report" : (task?.title ?? run.requestText.split(/\r?\n/)[0] ?? "Report"),
      summary: handoff?.summary ?? body.slice(0, MAX_SUMMARY),
      contentText: body,
      // Delegated work is reviewed through the parent's report; plan steps the Reviewer already checked need no second look.
      reviewStatus: run.kind === "delegation" || wroteDocuments ? "not_required" : "pending_review",
      dedupeKey: `report:${run.id}`
    });
  }

  for (const [index, item] of (handoff?.artifacts ?? []).entries()) {
    const kind = HANDOFF_KIND[item.type] ?? "link";
    let fileId: string | null = null;
    if (kind === "file") {
      const file = await prisma.file.findFirst({
        where: { organizationId: run.organizationId, archivedAt: null, OR: [{ path: item.ref }, { id: item.ref }] },
        select: { id: true }
      });
      fileId = file?.id ?? null;
      // Files written in this run are already registered as documents; do not list them twice, but give the
      // document the human title the handoff used instead of its path.
      const existingDocument = fileId
        ? await prisma.artifact.findFirst({ where: { organizationId: run.organizationId, fileId, rootRunId: run.rootRunId }, select: { id: true, title: true, ref: true } })
        : null;
      if (existingDocument) {
        if (item.title && item.title !== existingDocument.title && existingDocument.title.includes("/")) {
          await prisma.artifact.update({ where: { id: existingDocument.id }, data: { title: clip(item.title, MAX_TITLE) ?? existingDocument.title, ref: existingDocument.ref ?? item.ref } });
        }
        continue;
      }
    }
    await registerArtifact({
      ...base,
      kind: kind === "file" && fileId ? "document" : kind,
      title: item.title ?? item.ref,
      ref: item.ref,
      fileId,
      reviewStatus: run.kind === "delegation" ? "not_required" : "pending_review",
      dedupeKey: `handoff:${run.id}:${index}`
    });
  }
}

// ── Queries ───────────────────────────────────────────────────────────────────

export type ArtifactFilter = {
  reviewStatus?: string;
  kind?: string;
  departmentId?: string;
  runId?: string;
  planId?: string;
  q?: string;
};

export function artifactWhere(orgId: string, filter: ArtifactFilter): Prisma.ArtifactWhereInput {
  return {
    organizationId: orgId,
    ...(filter.reviewStatus ? { reviewStatus: filter.reviewStatus } : {}),
    ...(filter.kind ? { kind: filter.kind } : {}),
    ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
    ...(filter.runId ? { OR: [{ runId: filter.runId }, { rootRunId: filter.runId }] } : {}),
    ...(filter.planId ? { planId: filter.planId } : {}),
    ...(filter.q ? { title: { contains: filter.q, mode: "insensitive" as const } } : {})
  };
}
