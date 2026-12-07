import { z } from "zod";
import { paginationQuerySchema } from "./common";
import { artifactKindSchema, artifactReviewStatusSchema, departmentSlugSchema, effortSchema, modelTierSchema, runKindSchema, runStatusSchema } from "./domain";

/** Request bodies and query strings of the core API. Route handlers validate with exactly these schemas. */

const text = (max: number) => z.string().trim().min(1).max(max);

// Auth and companies
export const guestSignInRequest = z.object({ displayName: z.string().trim().min(1).max(80), email: z.string().trim().email().max(180) });
export const logoutRequest = z.object({ everywhere: z.boolean().default(false) });
export const createCompanyRequest = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(2500).optional() });
export const updateCompanyRequest = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(2500).nullable().optional(),
  stage: z.enum(["idea", "pre-launch", "launched", "revenue", "scaling"]).nullable().optional()
});
/** One call to go from a named company to eight working departments and a written business plan. */
export const setupCompanyRequest = z.object({
  description: z.string().trim().min(20).max(2500),
  customer: z.string().trim().max(300).optional(),
  problem: z.string().trim().max(600).optional(),
  monetization: z.string().trim().max(300).optional(),
  stage: z.enum(["idea", "pre-launch", "launched", "revenue", "scaling"]).optional()
});

// Departments and agents
export const updateDepartmentRequest = z.object({
  modelTier: modelTierSchema.nullable().optional(),
  effort: effortSchema.nullable().optional(),
  maxTurns: z.number().int().min(1).max(60).nullable().optional(),
  dailyBudgetCents: z.number().int().min(0).max(1_000_000).nullable().optional()
});

// Runs
export const startRunRequest = z
  .object({
    instruction: text(8000),
    agentId: z.string().min(1).optional(),
    department: departmentSlugSchema.optional(),
    title: z.string().trim().max(180).optional()
  })
  .refine((value) => !!value.agentId || !!value.department, { message: "Give an agentId or a department.", path: ["department"] });
export const listRunsQuery = paginationQuerySchema.extend({
  status: z.union([runStatusSchema, z.array(runStatusSchema)]).optional(),
  /** active = queued, running or waiting · finished = completed, failed or cancelled. */
  state: z.enum(["active", "finished"]).optional(),
  kind: z.union([runKindSchema, z.array(runKindSchema)]).optional(),
  department: departmentSlugSchema.optional(),
  agentId: z.string().min(1).optional(),
  planId: z.string().min(1).optional(),
  /** The run of one session (deep links from notifications) or the runs of one task. Ignore rootOnly. */
  sessionId: z.string().min(1).optional(),
  taskId: z.string().min(1).optional(),
  /** Only top-level runs (default true). */
  rootOnly: z.enum(["true", "false"]).default("true")
});
export const runEventsQuery = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500)
});
export const retryRunRequest = z.object({ message: z.string().trim().max(8000).optional() });
export const runCommentRequest = z.object({ body: text(4000) });

// Approvals and questions
export const decideApprovalRequest = z.object({
  action: z.enum(["approve", "deny"]),
  /** once: this call · run: later calls of this tool in this run · always: this agent from now on (admins). */
  scope: z.enum(["once", "run", "always"]).default("once"),
  editedInput: z.record(z.string(), z.unknown()).nullable().optional(),
  note: z.string().trim().max(500).optional()
});
export const answerQuestionRequest = z.object({ answer: text(4000) });

// Plans
export const createPlanRequest = z.object({
  goal: z.string().trim().min(3).max(1000),
  context: z.string().trim().max(4000).nullable().optional(),
  roadmapItemId: z.string().trim().min(1).nullable().optional(),
  /** Start without review when the plan fits the daily budget. Honoured for owners and admins only. */
  autoApprove: z.boolean().optional()
});

// Artifacts
export const listArtifactsQuery = paginationQuerySchema.extend({
  reviewStatus: artifactReviewStatusSchema.optional(),
  kind: artifactKindSchema.optional(),
  department: departmentSlugSchema.optional(),
  runId: z.string().min(1).optional(),
  planId: z.string().min(1).optional(),
  fileId: z.string().min(1).optional(),
  q: z.string().trim().max(200).optional()
});
export const reviewArtifactRequest = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("accept"), note: z.string().trim().max(2000).optional() }),
  /** Starts a follow-up run for the same agent with the feedback. */
  z.object({ decision: z.literal("request_changes"), note: text(4000) })
]);

// Chat
export const createThreadRequest = z.object({ title: z.string().trim().max(120).optional() });
/** The screen the founder is on when they message Cofounder. The server looks the entity up itself (tenant-scoped). */
export const pageContextSchema = z.object({
  kind: z.enum(["home", "inbox", "work", "outputs", "run", "output", "plan", "team", "department", "settings", "other"]),
  path: z.string().trim().max(300),
  /** Run, artifact or plan id, or department slug, for the detail screens. */
  entityId: z.string().trim().max(120).optional()
});
export type PageContext = z.infer<typeof pageContextSchema>;
export const sendMessageRequest = z.object({ body: text(8000), page: pageContextSchema.optional() });

// Usage
export const usageQuery = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) });

export type StartRunRequest = z.infer<typeof startRunRequest>;
export type ListRunsQuery = z.input<typeof listRunsQuery>;
export type ReviewArtifactRequest = z.infer<typeof reviewArtifactRequest>;
export type DecideApprovalRequest = z.input<typeof decideApprovalRequest>;
export type SetupCompanyRequest = z.infer<typeof setupCompanyRequest>;
export type UpdateDepartmentRequest = z.infer<typeof updateDepartmentRequest>;
export type ListArtifactsQuery = z.input<typeof listArtifactsQuery>;

export const updateAgentRequest = z.object({
  permissionMode: z.enum(["review_required", "sandbox_only", "trusted"]).optional(),
  /** Pin a model id (claude-opus-5-5, claude-sonnet-5-5, claude-haiku-4-5) or null for the tier. */
  model: z.enum(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-4-5"]).nullable().optional(),
  modelTier: z.enum(["triage", "worker", "planner"]).nullable().optional(),
  /** Integration skill keys that unlock tools. */
  skills: z.array(z.enum(["github-repository", "vercel-preview", "postiz-social", "email-outbound", "stripe-billing", "apify-scraping", "monitoring-ops", "supabase-database", "support-inbox"])).optional()
});
export type UpdateAgentRequest = z.infer<typeof updateAgentRequest>;

/** PATCH /settings/agent-policy (owners and admins). Without agentId it changes the company-wide policy. */
export const updateAgentPolicyRequest = z.object({
  agentId: z.string().trim().min(1).nullable().optional(),
  agentsPaused: z.boolean().optional(),
  perRunBudgetCents: z.number().int().min(1).max(100_000).nullable().optional(),
  dailyBudgetCents: z.number().int().min(1).max(1_000_000).nullable().optional(),
  autoApprove: z.array(z.string().trim().min(1)).max(50).optional(),
  alwaysAsk: z.array(z.string().trim().min(1)).max(50).optional()
});
export type UpdateAgentPolicyRequest = z.infer<typeof updateAgentPolicyRequest>;

/** POST /integrations/:provider/connect (owners and admins). Credentials are stored encrypted and never returned. */
export const connectIntegrationRequest = z.object({
  credentials: z.record(z.string().max(60), z.string().max(4000)).default({}),
  settings: z.record(z.string().max(60), z.string().max(500)).default({})
});
export type ConnectIntegrationRequest = z.input<typeof connectIntegrationRequest>;

/** Memory (GET/POST /memory, PATCH/DELETE /memory/:memoryId). */
export const listMemoryQuery = z.object({
  status: z.enum(["active", "proposed"]).optional(),
  scope: z.string().trim().max(120).optional(),
  q: z.string().trim().max(200).optional()
});
export const createMemoryRequest = z.object({
  scope: z.string().trim().min(1).max(120).default("org"),
  key: z.string().trim().min(1).max(120),
  value: z.string().trim().min(1).max(2000)
});
export const updateMemoryRequest = z
  .object({
    value: z.string().trim().min(1).max(2000).optional(),
    key: z.string().trim().min(1).max(120).optional(),
    scope: z.string().trim().min(1).max(120).optional(),
    /** Accept a proposed memory so agents start using it. */
    approve: z.boolean().optional()
  })
  .refine((body) => Object.keys(body).length > 0, "Nothing to change.");
export type CreateMemoryRequest = z.input<typeof createMemoryRequest>;
export type UpdateMemoryRequest = z.input<typeof updateMemoryRequest>;
