import type { Approval as ApprovalRow, Artifact as ArtifactRow, Run as RunRow } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import { parseStoredHandoff } from "@/lib/agents/engine/handoff";
import { ALWAYS_ASK_RISKS, classifyToolCall } from "@/lib/agents/policy/risk";
import { isBatchApprovable } from "@/lib/agents/policy/approval-inbox";
import type {
  AgentRef,
  Approval,
  Artifact,
  ArtifactKind,
  ArtifactReviewStatus,
  DepartmentRef,
  RunKind,
  RunStatus,
  RunSummary,
  StoredRunEvent,
  ToolCall,
  ToolRisk,
  WaitingFor
} from "@/contracts/domain";

/**
 * Database rows → contract shapes (src/contracts). Every mapper works on a batch and loads what it needs with a
 * fixed number of queries, so list endpoints have no N+1.
 */

const round = (cents: number) => Math.round(cents * 100) / 100;
const iso = (date: Date | null | undefined) => (date ? date.toISOString() : null);

type AgentInfo = { ref: AgentRef; department: DepartmentRef | null };

/** Agents (with their department) by id, in one query. */
export async function loadAgents(ids: Iterable<string>): Promise<Map<string, AgentInfo>> {
  const unique = [...new Set([...ids].filter(Boolean))];
  if (!unique.length) return new Map();
  const agents = await prisma.agent.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true, slug: true, department: { select: { id: true, name: true, slug: true } } }
  });
  return new Map(
    agents.map((agent) => [agent.id, { ref: { id: agent.id, name: agent.name, slug: agent.slug }, department: agent.department }])
  );
}

export async function loadDepartments(ids: Iterable<string>): Promise<Map<string, DepartmentRef>> {
  const unique = [...new Set([...ids].filter(Boolean))];
  if (!unique.length) return new Map();
  const rows = await prisma.department.findMany({ where: { id: { in: unique } }, select: { id: true, name: true, slug: true } });
  return new Map(rows.map((row) => [row.id, row]));
}

// ── Runs ──────────────────────────────────────────────────────────────────────

const RUN_KINDS = new Set<RunKind>(["task", "delegation", "consult", "plan", "plan_node", "review", "plan_report", "briefing"]);

export async function toRunSummaries(runs: RunRow[]): Promise<RunSummary[]> {
  if (!runs.length) return [];
  const sessionIds = runs.map((run) => run.sessionId);
  const runIds = runs.map((run) => run.id);
  const [agents, pending, children] = await Promise.all([
    loadAgents(runs.map((run) => run.agentId)),
    prisma.approval.groupBy({
      by: ["sessionId", "kind"],
      where: { sessionId: { in: sessionIds }, status: "pending" },
      _count: { _all: true }
    }),
    prisma.run.groupBy({ by: ["parentRunId"], where: { parentRunId: { in: runIds } }, _count: { _all: true } })
  ]);
  const pendingBySession = new Map<string, { tool: number; question: number }>();
  for (const row of pending) {
    const entry = pendingBySession.get(row.sessionId!) ?? { tool: 0, question: 0 };
    if (row.kind === "question") entry.question += row._count._all;
    else entry.tool += row._count._all;
    pendingBySession.set(row.sessionId!, entry);
  }
  const childCount = new Map(children.map((row) => [row.parentRunId!, row._count._all]));

  return runs.map((run) => {
    const agent = agents.get(run.agentId);
    const handoff = parseStoredHandoff(run.resultJson);
    const counts = pendingBySession.get(run.sessionId) ?? { tool: 0, question: 0 };
    let waitingFor: WaitingFor = null;
    if (run.status === "waiting_children") waitingFor = "children";
    else if (run.status === "waiting_approval") waitingFor = counts.question > 0 ? "input" : "approval";
    return {
      id: run.id,
      sessionId: run.sessionId,
      rootRunId: run.rootRunId,
      parentRunId: run.parentRunId,
      depth: run.depth,
      kind: (RUN_KINDS.has(run.kind as RunKind) ? run.kind : "task") as RunKind,
      status: run.status as RunStatus,
      waitingFor,
      title: (run.requestText.split(/\r?\n/)[0] ?? "").slice(0, 160),
      agent: agent?.ref ?? { id: run.agentId, name: "Agent", slug: "agent" },
      department: agent?.department ?? null,
      taskId: run.taskId,
      planId: run.planId,
      planStepId: run.planNodeId,
      costCents: round(run.costCents),
      tokensIn: run.tokensIn,
      tokensOut: run.tokensOut,
      turns: run.turnCount,
      toolCalls: run.toolCalls,
      pendingApprovals: counts.tool + counts.question,
      childCount: childCount.get(run.id) ?? 0,
      summary: handoff?.summary.slice(0, 280) ?? (run.status === "completed" ? run.outputText.trim().slice(0, 280) || null : null),
      error: run.errorMessage,
      createdAt: run.createdAt.toISOString(),
      startedAt: iso(run.startedAt),
      finishedAt: iso(run.finishedAt)
    };
  });
}

/**
 * Tool calls of a run, rebuilt from its event log: each `tool_call` paired with the `approval_required` and
 * `tool_result` that followed for the same tool, in order.
 */
export function toolCallsFromEvents(events: StoredRunEvent[]): ToolCall[] {
  const calls: ToolCall[] = [];
  const open = new Map<string, ToolCall[]>();
  const approvals = new Map<string, string>();
  for (const { seq, at, event } of events) {
    if (event.type === "approval_required") {
      approvals.set(event.tool, event.approvalId);
      const waiting = open.get(event.tool)?.[0];
      if (waiting) {
        waiting.status = "waiting_approval";
        waiting.approvalId = event.approvalId;
      }
    } else if (event.type === "tool_call") {
      const call: ToolCall = {
        seq,
        tool: event.tool,
        risk: classifyToolCall(event.tool, event.input) as ToolRisk,
        input: event.input,
        status: "running",
        output: null,
        approvalId: null,
        startedAt: at,
        finishedAt: null
      };
      calls.push(call);
      open.set(event.tool, [...(open.get(event.tool) ?? []), call]);
    } else if (event.type === "tool_result") {
      const queue = open.get(event.tool) ?? [];
      const call = queue.shift();
      if (call) {
        call.output = event.output;
        call.finishedAt = at;
        const denied = !event.success && /denied|not approved|declined|refused/i.test(event.output);
        call.status = event.success ? "succeeded" : denied ? "denied" : "failed";
        if (!call.approvalId && approvals.has(event.tool)) call.approvalId = approvals.get(event.tool)!;
      }
    }
  }
  return calls;
}

// ── Approvals ─────────────────────────────────────────────────────────────────

function parseObject(json: string | null): Record<string, unknown> {
  try {
    const value = JSON.parse(json ?? "{}") as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const APPROVAL_STATUS: Record<string, Approval["status"]> = {
  pending: "pending",
  approved: "approved",
  denied: "denied",
  rejected: "denied",
  expired: "expired",
  answered: "answered",
  cancelled: "cancelled",
  canceled: "cancelled"
};

export async function toApprovals(rows: ApprovalRow[]): Promise<Approval[]> {
  if (!rows.length) return [];
  const [agents, runs] = await Promise.all([
    loadAgents(rows.map((row) => row.requestedByAgentId ?? "")),
    prisma.run.findMany({ where: { sessionId: { in: rows.map((row) => row.sessionId).filter((id): id is string => !!id) } }, select: { id: true, sessionId: true } })
  ]);
  const runBySession = new Map(runs.map((run) => [run.sessionId, run.id]));
  return rows.map((row) => {
    const agent = row.requestedByAgentId ? agents.get(row.requestedByAgentId) : undefined;
    const isQuestion = row.kind === "question";
    const status = isQuestion && row.status === "approved" && row.responseText != null ? "answered" : (APPROVAL_STATUS[row.status] ?? "pending");
    return {
      id: row.id,
      kind: isQuestion ? "question" : "tool",
      status,
      toolName: row.toolName,
      summary: row.description ?? row.title,
      risk: row.riskLevel,
      alwaysAsk: !isQuestion && ALWAYS_ASK_RISKS.has(row.riskLevel as never),
      batchable: !isQuestion && isBatchApprovable(row.riskLevel),
      payload: parseObject(row.payloadJson),
      agent: agent ? { ...agent.ref, department: agent.department?.name ?? "" } : null,
      runId: row.sessionId ? (runBySession.get(row.sessionId) ?? null) : null,
      sessionId: row.sessionId,
      createdAt: row.createdAt.toISOString(),
      expiresAt: iso(row.expiresAt),
      decidedAt: iso(row.reviewedAt),
      decisionScope: row.decisionScope,
      answer: row.responseText
    };
  });
}

// ── Artifacts ─────────────────────────────────────────────────────────────────

export async function toArtifacts(rows: ArtifactRow[]): Promise<Artifact[]> {
  if (!rows.length) return [];
  const fileIds = rows.map((row) => row.fileId).filter((id): id is string => !!id);
  const [agents, departments, files, versions] = await Promise.all([
    loadAgents(rows.map((row) => row.agentId ?? "")),
    loadDepartments(rows.map((row) => row.departmentId ?? "")),
    fileIds.length ? prisma.file.findMany({ where: { id: { in: fileIds } }, select: { id: true, mimeType: true } }) : [],
    fileIds.length ? prisma.fileVersion.groupBy({ by: ["fileId"], where: { fileId: { in: fileIds } }, _max: { versionNumber: true } }) : []
  ]);
  const mimeByFile = new Map(files.map((file) => [file.id, file.mimeType]));
  const versionByFile = new Map(versions.map((row) => [row.fileId, row._max.versionNumber ?? 1]));
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as ArtifactKind,
    title: row.title,
    summary: row.summary,
    ref: row.ref,
    fileId: row.fileId,
    mimeType: row.fileId ? (mimeByFile.get(row.fileId) ?? null) : row.kind === "report" ? "text/markdown" : null,
    runId: row.runId,
    rootRunId: row.rootRunId,
    taskId: row.taskId,
    planId: row.planId,
    department: row.departmentId ? (departments.get(row.departmentId) ?? null) : null,
    agent: row.agentId ? (agents.get(row.agentId)?.ref ?? null) : null,
    reviewStatus: row.reviewStatus as ArtifactReviewStatus,
    reviewNote: row.reviewNote,
    reviewedAt: iso(row.reviewedAt),
    version: row.fileId ? (versionByFile.get(row.fileId) ?? 1) : 1,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }));
}

// ── Cursors ───────────────────────────────────────────────────────────────────

/** Opaque keyset cursor over (createdAt desc, id desc). */
export function encodeCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(JSON.stringify([row.createdAt.toISOString(), row.id])).toString("base64url");
}

export function decodeCursor(cursor: string | undefined | null): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as [string, string];
    const createdAt = new Date(at);
    return Number.isNaN(createdAt.getTime()) || typeof id !== "string" ? null : { createdAt, id };
  } catch {
    return null;
  }
}

/** Prisma `where` fragment for "after this cursor" in (createdAt desc, id desc) order. */
export function afterCursor(cursor: { createdAt: Date; id: string } | null) {
  if (!cursor) return {};
  return { OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] };
}

/** Take limit+1 rows, return a page with the next cursor. */
export function pageOf<T extends { createdAt: Date; id: string }>(rows: T[], limit: number): { rows: T[]; nextCursor: string | null } {
  const more = rows.length > limit;
  const page = more ? rows.slice(0, limit) : rows;
  return { rows: page, nextCursor: more ? encodeCursor(page[page.length - 1]!) : null };
}
