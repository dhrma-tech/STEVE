import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import { startAgentRun } from "@/lib/agents/run-service";
import { getRunBySession, listEvents } from "@/lib/agents/engine/run-store";
import { cancelRunTree, retryRun } from "@/lib/mission/data";
import { parseStoredHandoff } from "@/lib/agents/engine/handoff";
import { isTerminalStatus } from "@/lib/agents/engine/types";
import { runEventSchema, type RunDetail, type RunSummary, type StoredRunEvent } from "@/contracts/domain";
import type { z } from "zod";
import type { listRunsQuery, startRunRequest } from "@/contracts/requests";
import { afterCursor, decodeCursor, pageOf, toApprovals, toArtifacts, toolCallsFromEvents, toRunSummaries } from "@/lib/dto";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/utils/error";

/** Runs as the API exposes them: list, detail, event log, start, cancel, retry. Callers check membership first. */

type ListQuery = z.infer<typeof listRunsQuery>;

const ACTIVE = ["queued", "running", "waiting_approval", "waiting_children"];
const FINISHED = ["completed", "failed", "cancelled"];
const asArray = <T,>(value: T | T[] | undefined): T[] | undefined => (value === undefined ? undefined : Array.isArray(value) ? value : [value]);

export async function listRuns(orgId: string, query: ListQuery): Promise<{ items: RunSummary[]; nextCursor: string | null }> {
  const statuses = asArray(query.status) ?? (query.state === "active" ? ACTIVE : query.state === "finished" ? FINISHED : undefined);
  const kinds = asArray(query.kind);
  let departmentAgentIds: string[] | undefined;
  if (query.department) {
    const agents = await prisma.agent.findMany({
      where: { organizationId: orgId, department: { slug: query.department } },
      select: { id: true }
    });
    departmentAgentIds = agents.map((agent) => agent.id);
  }
  const where: Prisma.RunWhereInput = {
    organizationId: orgId,
    ...(query.rootOnly === "true" && !query.sessionId && !query.taskId ? { parentRunId: null } : {}),
    ...(query.sessionId ? { sessionId: query.sessionId } : {}),
    ...(query.taskId ? { taskId: query.taskId } : {}),
    ...(statuses ? { status: { in: statuses } } : {}),
    ...(kinds ? { kind: { in: kinds } } : {}),
    ...(query.agentId ? { agentId: query.agentId } : {}),
    ...(departmentAgentIds ? { agentId: { in: departmentAgentIds } } : {}),
    ...(query.planId ? { planId: query.planId } : {}),
    ...afterCursor(decodeCursor(query.cursor))
  };
  const rows = await prisma.run.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: query.limit + 1 });
  const page = pageOf(rows, query.limit);
  return { items: await toRunSummaries(page.rows), nextCursor: page.nextCursor };
}

export async function getRunSummary(orgId: string, runId: string): Promise<RunSummary | null> {
  const run = await prisma.run.findFirst({ where: { id: runId, organizationId: orgId } });
  return run ? ((await toRunSummaries([run]))[0] ?? null) : null;
}

/** A run's stored events in the contract shape. Unknown legacy event types are skipped. */
export async function runEvents(runId: string, after: number, limit: number): Promise<StoredRunEvent[]> {
  return (await runEventsPage(runId, after, limit)).events;
}

/** Like runEvents, plus the last sequence number read (skipped events still move a cursor forward). */
export async function runEventsPage(runId: string, after: number, limit: number): Promise<{ events: StoredRunEvent[]; scannedTo: number; full: boolean }> {
  const rows = await listEvents(runId, after, limit);
  const events: StoredRunEvent[] = [];
  for (const row of rows) {
    const parsed = runEventSchema.safeParse({ type: row.type, ...row.data });
    if (parsed.success) events.push({ seq: row.seq, at: row.createdAt.toISOString(), event: parsed.data });
  }
  return { events, scannedTo: rows.at(-1)?.seq ?? after, full: rows.length === limit };
}

export async function getRunDetail(orgId: string, runId: string): Promise<RunDetail | null> {
  const run = await prisma.run.findFirst({ where: { id: runId, organizationId: orgId } });
  if (!run) return null;
  const [summary] = await toRunSummaries([run]);
  const [children, approvals, artifacts, events, task] = await Promise.all([
    prisma.run.findMany({ where: { parentRunId: run.id }, orderBy: { createdAt: "asc" } }),
    prisma.approval.findMany({ where: { sessionId: run.sessionId }, orderBy: { createdAt: "asc" } }),
    prisma.artifact.findMany({ where: { organizationId: orgId, OR: [{ runId: run.id }, ...(run.parentRunId ? [] : [{ rootRunId: run.id }])] }, orderBy: { createdAt: "asc" } }),
    runEvents(run.id, 0, 5000),
    run.taskId ? prisma.task.findUnique({ where: { id: run.taskId }, select: { archivedAt: true } }) : null
  ]);
  let model: { id: string | null; tier: string | null } = { id: null, tier: null };
  try {
    const state = run.stateJson ? (JSON.parse(run.stateJson) as { modelId?: string; tier?: string | null }) : null;
    model = { id: state?.modelId ?? null, tier: state?.tier ?? null };
  } catch {
    /* no state yet */
  }
  const handoff = parseStoredHandoff(run.resultJson);
  return {
    ...summary!,
    request: run.requestText,
    output: run.outputText,
    handoff: handoff ? { ...handoff, openQuestions: handoff.openQuestions ?? [] } : null,
    mode: (["review_required", "sandbox_only", "trusted"].includes(run.mode) ? run.mode : "review_required") as RunDetail["mode"],
    model,
    toolCallList: toolCallsFromEvents(events),
    children: await toRunSummaries(children),
    approvals: await toApprovals(approvals),
    artifacts: await toArtifacts(artifacts),
    lastEventSeq: run.eventSeq,
    canCancel: !isTerminalStatus(run.status) && run.parentRunId === null,
    canRetry: isTerminalStatus(run.status) && run.parentRunId === null && run.kind === "task" && !!task && !task.archivedAt
  };
}

/**
 * Start work for an agent (or a department's default agent) from one instruction: creates the visible task and the
 * run, and returns the run.
 */
export async function startWork(params: { orgId: string; userId: string; body: z.infer<typeof startRunRequest> }): Promise<RunSummary> {
  const { orgId, userId, body } = params;
  let agent = body.agentId
    ? await prisma.agent.findFirst({ where: { id: body.agentId, organizationId: orgId, archivedAt: null }, select: { id: true, departmentId: true } })
    : null;
  if (body.agentId && !agent) throw new NotFoundError("Agent not found.");
  if (!agent && body.department) {
    const department = await prisma.department.findFirst({ where: { organizationId: orgId, slug: body.department }, select: { id: true } });
    if (!department) throw new ConflictError("This company's departments are not set up yet. Finish company setup first.");
    agent =
      (await prisma.agent.findFirst({ where: { organizationId: orgId, departmentId: department.id, isDefault: true, archivedAt: null }, select: { id: true, departmentId: true } })) ??
      (await prisma.agent.findFirst({ where: { organizationId: orgId, departmentId: department.id, archivedAt: null }, select: { id: true, departmentId: true } }));
    if (!agent) throw new ConflictError("This department has no agent.");
  }
  if (!agent) throw new ValidationError("Give an agentId or a department.");

  const firstLine = body.instruction.split(/\r?\n/)[0]!.trim();
  const title = body.title?.trim() || (firstLine.length > 80 ? `${firstLine.slice(0, 79)}…` : firstLine);
  const task = await prisma.task.create({
    data: {
      organizationId: orgId,
      departmentId: agent.departmentId,
      agentId: agent.id,
      createdByUserId: userId,
      title,
      description: body.instruction,
      type: "agent_task",
      status: "queued",
      metadataJson: JSON.stringify({ source: "start_run" })
    }
  });
  const session = await startAgentRun({ orgId, taskId: task.id, agentId: agent.id, message: body.instruction });
  if (!session) throw new ConflictError("The agent could not be started.");
  const run = await getRunBySession(session.id);
  if (!run) throw new ConflictError("The run was not created.");
  return (await getRunSummary(orgId, run.id))!;
}

export async function cancelRunById(orgId: string, runId: string) {
  const result = await cancelRunTree({ orgId, runId });
  if (result.kind === "not_found") throw new NotFoundError("Run not found.");
  if (result.kind === "conflict") throw new ConflictError(result.message);
  return (await getRunSummary(orgId, runId))!;
}

export async function retryRunById(orgId: string, runId: string, message?: string | null) {
  const result = await retryRun({ orgId, runId, message });
  if (result.kind === "not_found") throw new NotFoundError("Run not found.");
  if (result.kind === "conflict") throw new ConflictError(result.message);
  const run = await getRunBySession(result.value.sessionId);
  return (await getRunSummary(orgId, run!.id))!;
}
