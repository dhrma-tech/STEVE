import { prisma } from "@/lib/db/client";
import { startAgentRun } from "@/lib/agents/run-service";
import { getRunBySession } from "@/lib/agents/engine/run-store";
import type { z } from "zod";
import type { listArtifactsQuery, reviewArtifactRequest } from "@/contracts/requests";
import type { Artifact, ArtifactDetail } from "@/contracts/domain";
import { afterCursor, decodeCursor, pageOf, toArtifacts } from "@/lib/dto";
import { fileText } from "@/lib/files/workspace";
import { audit } from "@/lib/security/audit";
import { artifactWhere } from "./store";
import { ConflictError, NotFoundError } from "@/lib/utils/error";

/** Listing, reading and reviewing artifacts. Callers check membership and role first. */

export async function listArtifacts(orgId: string, query: z.infer<typeof listArtifactsQuery>) {
  let departmentId: string | undefined;
  if (query.department) {
    const department = await prisma.department.findFirst({ where: { organizationId: orgId, slug: query.department }, select: { id: true } });
    if (!department) return { items: [] as Artifact[], nextCursor: null };
    departmentId = department.id;
  }
  const rows = await prisma.artifact.findMany({
    where: {
      AND: [
        artifactWhere(orgId, { reviewStatus: query.reviewStatus, kind: query.kind, departmentId, runId: query.runId, planId: query.planId, q: query.q }),
        query.fileId ? { fileId: query.fileId } : {},
        afterCursor(decodeCursor(query.cursor))
      ]
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1
  });
  const page = pageOf(rows, query.limit);
  return { items: await toArtifacts(page.rows), nextCursor: page.nextCursor };
}

export async function getArtifact(orgId: string, artifactId: string): Promise<ArtifactDetail | null> {
  const row = await prisma.artifact.findFirst({ where: { id: artifactId, organizationId: orgId } });
  if (!row) return null;
  const [artifact] = await toArtifacts([row]);
  let content: string | null = row.contentText;
  let versions: ArtifactDetail["versions"] = [];
  if (row.fileId) {
    const file = await prisma.file.findUnique({
      where: { id: row.fileId },
      include: { versions: { orderBy: { versionNumber: "asc" }, select: { versionNumber: true, createdAt: true, sizeBytes: true } } }
    });
    if (file) {
      content = fileText(file);
      versions = file.versions.map((v) => ({ version: v.versionNumber, createdAt: v.createdAt.toISOString(), sizeBytes: v.sizeBytes }));
    }
  }
  return { ...artifact!, content, versions };
}

/**
 * Accept an artifact, or request changes: the note goes to the same agent as a follow-up run on the same task, and
 * the artifact records which run is addressing it.
 */
export async function reviewArtifact(params: { orgId: string; artifactId: string; userId: string; body: z.infer<typeof reviewArtifactRequest> }) {
  const { orgId, artifactId, userId, body } = params;
  const row = await prisma.artifact.findFirst({ where: { id: artifactId, organizationId: orgId } });
  if (!row) throw new NotFoundError("Artifact not found.");

  let followUpRunId: string | null = null;
  if (body.decision === "request_changes") {
    if (!row.taskId || !row.agentId) throw new ConflictError("This artifact has no task and agent to send the changes to.");
    const where = row.ref ? ` (${row.ref})` : "";
    const message = [
      `A reviewer asked for changes to "${row.title}"${where}.`,
      "",
      "Reviewer's note:",
      body.note,
      "",
      row.fileId ? "Read the current file, make the changes, and write it again at the same path." : "Address the note and produce an updated result."
    ].join("\n");
    const session = await startAgentRun({ orgId, taskId: row.taskId, agentId: row.agentId, message });
    if (!session) throw new ConflictError("The task or its agent no longer exists.");
    followUpRunId = (await getRunBySession(session.id))?.id ?? null;
  }

  await prisma.artifact.update({
    where: { id: row.id },
    data: {
      reviewStatus: body.decision === "accept" ? "accepted" : "changes_requested",
      reviewNote: body.note ?? null,
      reviewedByUserId: userId,
      reviewedAt: new Date(),
      ...(followUpRunId ? { followUpRunId } : {})
    }
  });
  await audit({
    orgId,
    actorUserId: userId,
    action: body.decision === "accept" ? "artifact.accepted" : "artifact.changes_requested",
    targetType: "artifact",
    targetId: row.id,
    metadata: { followUpRunId }
  });
  return { artifact: (await getArtifact(orgId, row.id))!, followUpRunId };
}
