import { z } from "zod";
import { centsSchema, idSchema, isoDateSchema, nullableIsoDate, roleSchema } from "./common";

/**
 * The domain objects the API returns. These are the only shapes a client should rely on; fields not listed here are
 * not part of the contract.
 */

// ── Enums ─────────────────────────────────────────────────────────────────────

export const DEPARTMENT_SLUGS = ["engineering", "marketing", "sales", "design", "support", "operations", "finance", "legal"] as const;
export const departmentSlugSchema = z.enum(DEPARTMENT_SLUGS);
export type DepartmentSlug = z.infer<typeof departmentSlugSchema>;

export const runStatusSchema = z.enum(["queued", "running", "waiting_approval", "waiting_children", "completed", "failed", "cancelled"]);
export type RunStatus = z.infer<typeof runStatusSchema>;
export const ACTIVE_RUN_STATUSES: readonly RunStatus[] = ["queued", "running", "waiting_approval", "waiting_children"];

/** Why a run that is not running is parked: a tool approval, an answer to a question, or delegated work. */
export const waitingForSchema = z.enum(["approval", "input", "children"]).nullable();
export type WaitingFor = z.infer<typeof waitingForSchema>;

/** task: a person asked · delegation: another agent handed work · consult: a read-only question between agents ·
 *  plan / plan_node / review / plan_report: the Chief of Staff's planning, a plan step, the Reviewer, the final report ·
 *  briefing: the daily briefing. */
export const runKindSchema = z.enum(["task", "delegation", "consult", "plan", "plan_node", "review", "plan_report", "briefing"]);
export type RunKind = z.infer<typeof runKindSchema>;

export const toolRiskSchema = z.enum(["read", "write_internal", "destructive", "external_write", "external_comms", "spend", "delegate"]);
export type ToolRisk = z.infer<typeof toolRiskSchema>;

export const permissionModeSchema = z.enum(["review_required", "sandbox_only", "trusted"]);
export const modelTierSchema = z.enum(["triage", "worker", "planner"]);
export const effortSchema = z.enum(["low", "medium", "high", "xhigh", "max"]);

export const artifactKindSchema = z.enum(["document", "file", "report", "link", "pr", "deployment", "post", "email", "record", "task"]);
export type ArtifactKind = z.infer<typeof artifactKindSchema>;
export const artifactReviewStatusSchema = z.enum(["pending_review", "accepted", "changes_requested", "not_required"]);
export type ArtifactReviewStatus = z.infer<typeof artifactReviewStatusSchema>;

export const planStatusSchema = z.enum(["drafting", "proposed", "running", "replanning", "reporting", "completed", "failed", "cancelled"]);
export const planStepStatusSchema = z.enum(["pending", "starting", "running", "reviewing", "done", "failed", "skipped"]);

// ── People and companies ──────────────────────────────────────────────────────

export const userSchema = z.object({
  id: idSchema,
  email: z.string().nullable(),
  name: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  /** Signed in with the guest (sandbox) sign-in rather than GitHub. */
  isGuest: z.boolean()
});
export type User = z.infer<typeof userSchema>;

export const companySummarySchema = z.object({
  id: idSchema,
  name: z.string(),
  slug: z.string(),
  role: roleSchema,
  /** onboarding: created, departments not yet set up · active: departments and agents exist. */
  status: z.enum(["onboarding", "active"])
});
export type CompanySummary = z.infer<typeof companySummarySchema>;

export const companySchema = companySummarySchema.extend({
  description: z.string().nullable(),
  stage: z.string().nullable(),
  businessPlanArtifactId: idSchema.nullable(),
  agentsPaused: z.boolean(),
  createdAt: isoDateSchema
});
export type Company = z.infer<typeof companySchema>;

export const sessionSchema = z.object({
  user: userSchema.nullable(),
  companies: z.array(companySummarySchema),
  activeCompanyId: idSchema.nullable(),
  /** Whether the guest sign-in is offered (development, or no GitHub OAuth configured). */
  guestSignInEnabled: z.boolean(),
  githubSignInEnabled: z.boolean()
});
export type Session = z.infer<typeof sessionSchema>;

// ── Departments and agents ────────────────────────────────────────────────────

export const agentRefSchema = z.object({ id: idSchema, name: z.string(), slug: z.string() });
export type AgentRef = z.infer<typeof agentRefSchema>;
export const departmentRefSchema = z.object({ id: idSchema, name: z.string(), slug: z.string() });
export type DepartmentRef = z.infer<typeof departmentRefSchema>;

export const agentSchema = z.object({
  id: idSchema,
  slug: z.string(),
  name: z.string(),
  role: z.string().nullable(),
  department: departmentRefSchema,
  status: z.enum(["idle", "running", "paused", "error", "archived"]),
  isDefault: z.boolean(),
  /** Chief of Staff and Reviewer: they steer the team and are not edited like department agents. */
  isSystem: z.boolean(),
  permissionMode: permissionModeSchema,
  /** A pinned model id, or null for the department / run-kind tier. */
  model: z.string().nullable(),
  modelTier: modelTierSchema.nullable(),
  /** Integration skill keys that unlock tools (github-repository, stripe-billing, ...). */
  skills: z.array(z.string()),
  /** Every tool this agent can call, with its risk. */
  tools: z.array(z.object({ name: z.string(), risk: toolRiskSchema }))
});
export type Agent = z.infer<typeof agentSchema>;

export const departmentSettingsSchema = z.object({
  modelTier: modelTierSchema.nullable(),
  effort: effortSchema.nullable(),
  /** Model turns one of this department's agents may take in a run (default 20). */
  maxTurns: z.number().int().nullable(),
  dailyBudgetCents: z.number().int().nullable()
});

export const departmentSchema = z.object({
  id: idSchema,
  slug: departmentSlugSchema,
  name: z.string(),
  description: z.string(),
  /** What this department is for and what it produces (from its charter). */
  mission: z.string(),
  deliverables: z.array(z.string()),
  agents: z.array(agentRefSchema.extend({ status: z.string(), isDefault: z.boolean() })),
  settings: departmentSettingsSchema,
  stats: z.object({
    activeRuns: z.number().int(),
    waitingRuns: z.number().int(),
    artifactsToReview: z.number().int(),
    spentTodayCents: centsSchema
  })
});
export type Department = z.infer<typeof departmentSchema>;

// ── Runs ──────────────────────────────────────────────────────────────────────

export const handoffSchema = z.object({
  status: z.enum(["done", "blocked", "failed", "needs_input"]),
  summary: z.string(),
  artifacts: z.array(z.object({ type: z.string(), ref: z.string(), title: z.string().optional() })),
  findings: z.array(z.string()),
  nextSteps: z.array(z.string()),
  openQuestions: z.array(z.string()),
  confidence: z.number().optional(),
  costCents: centsSchema
});
export type Handoff = z.infer<typeof handoffSchema>;

export const runSummarySchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  rootRunId: idSchema,
  parentRunId: idSchema.nullable(),
  depth: z.number().int(),
  kind: runKindSchema,
  status: runStatusSchema,
  waitingFor: waitingForSchema,
  /** First line of the request, ≤ 160 chars. */
  title: z.string(),
  agent: agentRefSchema,
  department: departmentRefSchema.nullable(),
  taskId: idSchema.nullable(),
  planId: idSchema.nullable(),
  planStepId: idSchema.nullable(),
  /** This run and everything it delegated. */
  costCents: centsSchema,
  tokensIn: z.number().int(),
  tokensOut: z.number().int(),
  turns: z.number().int(),
  toolCalls: z.number().int(),
  pendingApprovals: z.number().int(),
  childCount: z.number().int(),
  summary: z.string().nullable(),
  error: z.string().nullable(),
  createdAt: isoDateSchema,
  startedAt: nullableIsoDate,
  finishedAt: nullableIsoDate
});
export type RunSummary = z.infer<typeof runSummarySchema>;

export const toolCallSchema = z.object({
  /** Event sequence number of the call; stable within the run. */
  seq: z.number().int(),
  tool: z.string(),
  risk: toolRiskSchema,
  input: z.unknown(),
  status: z.enum(["running", "waiting_approval", "succeeded", "failed", "denied"]),
  output: z.string().nullable(),
  approvalId: idSchema.nullable(),
  startedAt: isoDateSchema,
  finishedAt: nullableIsoDate
});
export type ToolCall = z.infer<typeof toolCallSchema>;

export const approvalSchema = z.object({
  id: idSchema,
  kind: z.enum(["tool", "question"]),
  status: z.enum(["pending", "approved", "denied", "expired", "answered", "cancelled"]),
  toolName: z.string().nullable(),
  summary: z.string(),
  risk: z.string(),
  /** Contacts people, spends money or ships to production: never pre-approved, never batch-approved. */
  alwaysAsk: z.boolean(),
  /** May be approved together with others (POST /approvals/batch). */
  batchable: z.boolean(),
  /** The call's arguments (secrets redacted) or, for a question, { question, context, options }. */
  payload: z.record(z.string(), z.unknown()),
  agent: agentRefSchema.extend({ department: z.string() }).nullable(),
  runId: idSchema.nullable(),
  sessionId: idSchema.nullable(),
  createdAt: isoDateSchema,
  expiresAt: nullableIsoDate,
  decidedAt: nullableIsoDate,
  decisionScope: z.string().nullable(),
  answer: z.string().nullable()
});
export type Approval = z.infer<typeof approvalSchema>;

export const artifactSchema = z.object({
  id: idSchema,
  kind: artifactKindSchema,
  title: z.string(),
  summary: z.string().nullable(),
  /** External reference (URL, PR link, deployment id, file path) when there is one. */
  ref: z.string().nullable(),
  fileId: idSchema.nullable(),
  mimeType: z.string().nullable(),
  runId: idSchema.nullable(),
  rootRunId: idSchema.nullable(),
  taskId: idSchema.nullable(),
  planId: idSchema.nullable(),
  department: departmentRefSchema.nullable(),
  agent: agentRefSchema.nullable(),
  reviewStatus: artifactReviewStatusSchema,
  reviewNote: z.string().nullable(),
  reviewedAt: nullableIsoDate,
  version: z.number().int(),
  createdAt: isoDateSchema,
  updatedAt: isoDateSchema
});
export type Artifact = z.infer<typeof artifactSchema>;

export const artifactDetailSchema = artifactSchema.extend({
  /** Text content for documents, reports and text files (≤ 1 MB); null for binary or external artifacts. */
  content: z.string().nullable(),
  versions: z.array(z.object({ version: z.number().int(), createdAt: isoDateSchema, sizeBytes: z.number().int() }))
});
export type ArtifactDetail = z.infer<typeof artifactDetailSchema>;

// ── Run events (the trace) ────────────────────────────────────────────────────

/** One entry of a run's append-only event log. `seq` increases by 1 within a run and is the SSE id. */
export const runEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("status"), status: runStatusSchema, waitingFor: waitingForSchema, reason: z.string().nullable().optional() }),
  z.object({ type: z.literal("text_delta"), delta: z.string() }),
  z.object({ type: z.literal("tool_call"), tool: z.string(), input: z.record(z.string(), z.unknown()) }),
  z.object({ type: z.literal("tool_result"), tool: z.string(), output: z.string(), success: z.boolean() }),
  z.object({
    type: z.literal("approval_required"),
    tool: z.string(),
    input: z.unknown(),
    approvalId: idSchema,
    risk: z.string().optional(),
    summary: z.string().optional(),
    reason: z.string().optional()
  }),
  z.object({ type: z.literal("delegate_start"), childAgentSlug: z.string(), childSessionId: idSchema, childRunId: idSchema.optional(), kind: z.string().optional(), objective: z.string().optional() }),
  z.object({
    type: z.literal("delegate_done"),
    childAgentSlug: z.string(),
    output: z.string(),
    childSessionId: idSchema.optional(),
    status: z.string().optional(),
    summary: z.string().optional(),
    costCents: z.number().optional()
  }),
  z.object({ type: z.literal("question_asked"), approvalId: idSchema, question: z.string(), context: z.string().nullable().optional(), options: z.array(z.string()).optional() }),
  z.object({ type: z.literal("question_answered"), approvalId: idSchema, answer: z.string().nullable(), status: z.string() }),
  z.object({ type: z.literal("limit_reached"), limit: z.string(), message: z.string() }),
  z.object({
    type: z.literal("model_usage"),
    modelId: z.string(),
    requestedModelId: z.string(),
    tier: z.string().nullable(),
    inputTokens: z.number(),
    outputTokens: z.number(),
    cacheReadTokens: z.number(),
    cacheWriteTokens: z.number(),
    costCents: z.number(),
    toolCalls: z.array(z.string()),
    latencyMs: z.number()
  }),
  z.object({ type: z.literal("injection_suspected"), tool: z.string(), excerpt: z.string() }),
  z.object({ type: z.literal("artifact"), artifactId: idSchema, kind: artifactKindSchema, title: z.string() }),
  z.object({ type: z.literal("done"), output: z.string() }),
  z.object({ type: z.literal("error"), message: z.string() })
]);
export type RunEventPayload = z.infer<typeof runEventSchema>;
export type RunEventType = RunEventPayload["type"];

export const storedRunEventSchema = z.object({ seq: z.number().int(), at: isoDateSchema, event: runEventSchema });
export type StoredRunEvent = z.infer<typeof storedRunEventSchema>;

export const runDetailSchema = runSummarySchema.extend({
  request: z.string(),
  output: z.string(),
  handoff: handoffSchema.nullable(),
  mode: permissionModeSchema,
  model: z.object({ id: z.string().nullable(), tier: z.string().nullable() }),
  toolCallList: z.array(toolCallSchema),
  children: z.array(runSummarySchema),
  approvals: z.array(approvalSchema),
  artifacts: z.array(artifactSchema),
  lastEventSeq: z.number().int(),
  canCancel: z.boolean(),
  canRetry: z.boolean()
});
export type RunDetail = z.infer<typeof runDetailSchema>;

// ── Plans ─────────────────────────────────────────────────────────────────────

export const planSummarySchema = z.object({
  id: idSchema,
  goal: z.string(),
  status: planStatusSchema,
  outcome: z.string().nullable(),
  steps: z.number().int(),
  done: z.number().int(),
  estimatedCostCents: centsSchema,
  createdAt: isoDateSchema,
  finishedAt: nullableIsoDate
});
export type PlanSummary = z.infer<typeof planSummarySchema>;

export const planStepSchema = z.object({
  id: idSchema,
  key: z.string(),
  title: z.string(),
  description: z.string(),
  status: planStepStatusSchema,
  agent: agentRefSchema.nullable(),
  department: departmentRefSchema.nullable(),
  dependsOn: z.array(z.string()),
  acceptanceCriteria: z.array(z.string()),
  review: z.boolean(),
  estimatedCostCents: centsSchema,
  estimatedMinutes: z.number(),
  riskNotes: z.string().nullable(),
  riskHotspots: z.array(z.string()),
  attempts: z.number().int(),
  feedback: z.string().nullable(),
  result: handoffSchema.nullable(),
  reviewResult: z.object({ verdict: z.enum(["pass", "fail", "skipped"]), summary: z.string(), findings: z.array(z.string()) }).nullable(),
  taskId: idSchema.nullable(),
  sessionId: idSchema.nullable(),
  reviewSessionId: idSchema.nullable(),
  startedAt: nullableIsoDate,
  finishedAt: nullableIsoDate
});
export type PlanStep = z.infer<typeof planStepSchema>;

export const planSchema = z.object({
  id: idSchema,
  goal: z.string(),
  status: planStatusSchema,
  outcome: z.string().nullable(),
  summary: z.string().nullable(),
  version: z.number().int(),
  replanCount: z.number().int(),
  maxReplans: z.number().int(),
  autoApprove: z.boolean(),
  roadmapItemId: idSchema.nullable(),
  taskId: idSchema.nullable(),
  planningSessionId: idSchema.nullable(),
  reportSessionId: idSchema.nullable(),
  estimatedCostCents: centsSchema,
  estimatedMinutes: z.number(),
  costCents: centsSchema,
  departments: z.array(z.string()),
  reportText: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: isoDateSchema,
  approvedAt: nullableIsoDate,
  finishedAt: nullableIsoDate,
  nodes: z.array(planStepSchema)
});
export type Plan = z.infer<typeof planSchema>;

// ── Conversation ──────────────────────────────────────────────────────────────

export const threadSchema = z.object({
  id: idSchema,
  title: z.string(),
  kind: z.enum(["company", "department", "task", "agent"]),
  taskId: idSchema.nullable(),
  agent: agentRefSchema.nullable(),
  lastMessageAt: nullableIsoDate,
  createdAt: isoDateSchema
});
export type Thread = z.infer<typeof threadSchema>;

export const messageSchema = z.object({
  id: idSchema,
  threadId: idSchema,
  sender: z.enum(["user", "assistant", "agent", "system"]),
  senderName: z.string().nullable(),
  body: z.string(),
  /** A run this message started (`/run` or "do it" replies), for a live card. */
  runId: idSchema.nullable(),
  /** A plan this message started (`/goal`). */
  planId: idSchema.nullable(),
  status: z.enum(["complete", "streaming", "error"]),
  createdAt: isoDateSchema
});
export type Message = z.infer<typeof messageSchema>;

// ── Usage ──────────────────────────────────────────────────────────

export const costBreakdownSchema = z.object({ key: z.string(), label: z.string(), costCents: centsSchema, tokens: z.number(), runs: z.number().int() });

export const usageSchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  totalCents: centsSchema,
  totalTokens: z.number(),
  todayCents: centsSchema,
  dailyBudgetCents: centsSchema,
  byDay: z.array(z.object({ date: z.string(), costCents: centsSchema, tokens: z.number() })),
  byDepartment: z.array(costBreakdownSchema),
  byAgent: z.array(costBreakdownSchema),
  byModel: z.array(costBreakdownSchema)
});
export type Usage = z.infer<typeof usageSchema>;

// ── Overview (home) ───────────────────────────────────────────────────────────

export const overviewSchema = z.object({
  company: companySchema,
  counts: z.object({
    activeRuns: z.number().int(),
    waitingForYou: z.number().int(),
    approvals: z.number().int(),
    questions: z.number().int(),
    plansToReview: z.number().int(),
    artifactsToReview: z.number().int(),
    memoriesToReview: z.number().int()
  }),
  spend: z.object({ todayCents: centsSchema, dailyBudgetCents: centsSchema, paused: z.boolean() }),
  departments: z.array(
    z.object({
      id: idSchema,
      slug: departmentSlugSchema,
      name: z.string(),
      activeRuns: z.number().int(),
      waitingRuns: z.number().int(),
      lastActivityAt: nullableIsoDate
    })
  ),
  activeRuns: z.array(runSummarySchema),
  recentArtifacts: z.array(artifactSchema),
  plans: z.array(planSummarySchema),
  model: z.object({ configured: z.boolean(), provider: z.string() })
});
export type Overview = z.infer<typeof overviewSchema>;

// ── Autonomy and budgets (GET/PATCH /api/orgs/:orgId/settings/agent-policy) ────

export const policyRecordSchema = z.object({
  agentsPaused: z.boolean(),
  perRunBudgetCents: z.number().int().nullable(),
  dailyBudgetCents: z.number().int().nullable(),
  /** Tool names that run without asking (never comms or spend). */
  autoApprove: z.array(z.string()),
  /** Tool names that always ask, even in trusted mode. */
  alwaysAsk: z.array(z.string())
});
export type PolicyRecord = z.infer<typeof policyRecordSchema>;

export const agentPolicyViewSchema = z.object({
  org: policyRecordSchema,
  agent: policyRecordSchema.nullable(),
  defaults: z.object({ maxDepth: z.number(), maxSteps: z.number(), maxToolCalls: z.number(), budgetCents: z.number(), dailyBudgetCents: z.number() }),
  toolRisks: z.record(z.string(), z.string())
});
export type AgentPolicyView = z.infer<typeof agentPolicyViewSchema>;

/** GET /api/approvals/one-tap?token= — what an emailed approve/deny link would do (422 with a message if it cannot). */
export const oneTapPreviewSchema = z.object({
  approvalId: idSchema,
  decision: z.enum(["approve", "deny"]),
  status: z.string(),
  summary: z.string(),
  risk: z.string(),
  agentName: z.string().nullable(),
  payload: z.record(z.string(), z.unknown())
});
export type OneTapPreview = z.infer<typeof oneTapPreviewSchema>;

// ── Integrations (GET /api/orgs/:orgId/integrations) ──────────────────────────

/** live: credentials set, tools call the real API · sandbox: no credentials, actions are recorded and nothing is sent ·
 *  off: no credentials and sandbox mode is off (production default). */
export const integrationModeSchema = z.enum(["live", "sandbox", "off"]);
export type IntegrationMode = z.infer<typeof integrationModeSchema>;

export const integrationActionSchema = z.object({
  id: idSchema,
  tool: z.string(),
  summary: z.string(),
  mode: z.enum(["live", "sandbox"]),
  /** recorded: a sandbox action (nothing was sent) · completed / failed: a live call's outcome. */
  status: z.enum(["recorded", "completed", "failed"]),
  sessionId: z.string().nullable(),
  createdAt: isoDateSchema
});
export type IntegrationAction = z.infer<typeof integrationActionSchema>;

export const integrationSchema = z.object({
  provider: z.string(),
  label: z.string(),
  category: z.string(),
  description: z.string(),
  departments: z.array(z.string()),
  tools: z.array(z.string()),
  mode: integrationModeSchema,
  /** The provider's own sign-in (OAuth) is available on this server. */
  oauth: z.boolean(),
  credentials: z.array(z.object({ field: z.string(), label: z.string(), required: z.boolean(), stored: z.boolean(), fromEnvironment: z.boolean() })),
  settings: z.array(
    z.object({ field: z.string(), label: z.string(), kind: z.enum(["text", "url", "email"]), required: z.boolean(), placeholder: z.string().nullable(), value: z.string().nullable() })
  ),
  lastCheck: z.object({ ok: z.boolean(), message: z.string(), at: isoDateSchema }).nullable(),
  /** What agents did through it, newest first (sandbox records and live outside actions). */
  actions: z.array(integrationActionSchema)
});
export type Integration = z.infer<typeof integrationSchema>;

// ── Memory (GET /api/orgs/:orgId/memory) ──────────────────────────────────────

export const memoryStatusSchema = z.enum(["active", "proposed"]);
export const memorySchema = z.object({
  id: idSchema,
  /** "org", "department:<slug>" or "agent:<id>". */
  scope: z.string(),
  scopeLabel: z.string(),
  key: z.string(),
  value: z.string(),
  /** active: agents use it · proposed: learned from a run, waiting for the founder. */
  status: memoryStatusSchema,
  confidence: z.number().nullable(),
  source: z.string().nullable(),
  sourceRunId: z.string().nullable(),
  updatedAt: isoDateSchema,
  history: z.array(z.object({ value: z.string(), source: z.string().nullable(), createdAt: isoDateSchema }))
});
export type Memory = z.infer<typeof memorySchema>;
export type MemoryScopeOption = { value: string; label: string };
