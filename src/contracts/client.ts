import type { z } from "zod";
import type { ApiErrorBody, ApiErrorCode, Page } from "./common";
import type {
  Agent,
  AgentPolicyView,
  OneTapPreview,
  PolicyRecord,
  Approval,
  Artifact,
  ArtifactDetail,
  Company,
  Department,
  Integration,
  Memory,
  MemoryScopeOption,
  Message,
  Overview,
  Plan,
  PlanSummary,
  RunDetail,
  RunSummary,
  Session,
  StoredRunEvent,
  Thread,
  Usage
} from "./domain";
import type {
  ConnectIntegrationRequest,
  CreateMemoryRequest,
  UpdateMemoryRequest,
  createCompanyRequest,
  createPlanRequest,
  decideApprovalRequest,
  guestSignInRequest,
  ListArtifactsQuery,
  ListRunsQuery,
  PageContext,
  ReviewArtifactRequest,
  setupCompanyRequest,
  StartRunRequest,
  UpdateAgentRequest,
  UpdateAgentPolicyRequest,
  updateCompanyRequest,
  UpdateDepartmentRequest
} from "./requests";
import type { ActivityMessage, ConversationStreamMessage, RunStreamMessage } from "./streams";

/**
 * The typed client the frontend uses for every call. Same-origin, cookie session. Errors throw `ApiError` with the
 * contract's code, status and request id. Streams return an unsubscribe function.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: unknown,
    public readonly requestId?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Query = Record<string, string | number | boolean | string[] | undefined | null>;

function qs(query?: Query): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v));
    else params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export type ClientOptions = { baseUrl?: string; fetch?: typeof fetch };

export function createApiClient(options: ClientOptions = {}) {
  const base = options.baseUrl ?? "";
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  async function request<T>(method: string, path: string, body?: unknown, query?: Query): Promise<T> {
    const res = await doFetch(`${base}${path}${qs(query)}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = (await res.json().catch(() => null)) as { data?: T } | ApiErrorBody | null;
    if (!res.ok || !json || "error" in json) {
      const error = json && "error" in json ? json.error : null;
      throw new ApiError(res.status, error?.code ?? "INTERNAL", error?.message ?? `Request failed (${res.status})`, error?.details, error?.requestId);
    }
    return (json as { data: T }).data;
  }

  const get = <T,>(path: string, query?: Query) => request<T>("GET", path, undefined, query);
  const post = <T,>(path: string, body: unknown = {}) => request<T>("POST", path, body);
  const patch = <T,>(path: string, body: unknown) => request<T>("PATCH", path, body);
  const del = <T,>(path: string) => request<T>("DELETE", path);
  const org = (orgId: string) => `/api/orgs/${encodeURIComponent(orgId)}`;

  /** Subscribe to an SSE endpoint with EventSource (auto-reconnects with Last-Event-ID). */
  function subscribe<M>(path: string, onMessage: (message: M) => void, onError?: (event: Event) => void): () => void {
    const source = new EventSource(`${base}${path}`, { withCredentials: true });
    source.onmessage = (event) => onMessage(JSON.parse(event.data) as M);
    if (onError) source.onerror = onError;
    return () => source.close();
  }

  return {
    auth: {
      session: () => get<Session>("/api/auth/session"),
      guestSignIn: (body: z.input<typeof guestSignInRequest>) => post<Session>("/api/auth/sandbox-login", body),
      githubSignInUrl: () => `${base}/api/auth/github`,
      logout: (everywhere = false) => post<{ ok: true; everywhere: boolean }>("/api/auth/logout", { everywhere })
    },
    companies: {
      create: (body: z.input<typeof createCompanyRequest>) => post<Company>("/api/orgs", body),
      get: (orgId: string) => get<Company>(org(orgId)),
      update: (orgId: string, body: z.input<typeof updateCompanyRequest>) => patch<Company>(org(orgId), body),
      setup: (orgId: string, body: z.input<typeof setupCompanyRequest>) => post<{ company: Company; planSource: "model" | "template" }>(`${org(orgId)}/setup`, body),
      overview: (orgId: string) => get<Overview>(`${org(orgId)}/overview`),
      usage: (orgId: string, days?: number) => get<Usage>(`${org(orgId)}/usage`, { days })
    },
    departments: {
      list: (orgId: string) => get<Department[]>(`${org(orgId)}/departments`),
      get: (orgId: string, idOrSlug: string) => get<Department>(`${org(orgId)}/departments/${encodeURIComponent(idOrSlug)}`),
      update: (orgId: string, idOrSlug: string, body: UpdateDepartmentRequest) => patch<Department>(`${org(orgId)}/departments/${encodeURIComponent(idOrSlug)}`, body)
    },
    agents: {
      list: (orgId: string) => get<Agent[]>(`${org(orgId)}/agents`),
      get: (orgId: string, idOrSlug: string) => get<Agent>(`${org(orgId)}/agents/${encodeURIComponent(idOrSlug)}`),
      update: (orgId: string, agentId: string, body: UpdateAgentRequest) => patch<Agent>(`${org(orgId)}/agents/${encodeURIComponent(agentId)}`, body)
    },
    runs: {
      list: (orgId: string, query: ListRunsQuery = {}) => get<Page<RunSummary>>(`${org(orgId)}/runs`, query as Query),
      start: (orgId: string, body: StartRunRequest) => post<RunSummary>(`${org(orgId)}/runs`, body),
      get: (orgId: string, runId: string) => get<RunDetail>(`${org(orgId)}/runs/${runId}`),
      events: (orgId: string, runId: string, after = 0, limit = 500) =>
        get<{ events: StoredRunEvent[]; lastSeq: number; hasMore: boolean }>(`${org(orgId)}/runs/${runId}/events`, { after, limit }),
      cancel: (orgId: string, runId: string) => post<RunSummary>(`${org(orgId)}/runs/${runId}/cancel`),
      retry: (orgId: string, runId: string, message?: string) => post<RunSummary>(`${org(orgId)}/runs/${runId}/retry`, { message }),
      comment: (orgId: string, runId: string, body: string) => post<{ messageId: string }>(`${org(orgId)}/runs/${runId}/comments`, { body }),
      stream: (orgId: string, runId: string, onMessage: (message: RunStreamMessage) => void, onError?: (event: Event) => void) =>
        subscribe<RunStreamMessage>(`${org(orgId)}/runs/${runId}/stream`, onMessage, onError)
    },
    activity: {
      stream: (orgId: string, onMessage: (message: ActivityMessage) => void, onError?: (event: Event) => void) =>
        subscribe<ActivityMessage>(`${org(orgId)}/stream`, onMessage, onError)
    },
    approvals: {
      inbox: (orgId: string) => get<{ items: Approval[]; role: string }>(`${org(orgId)}/approvals`),
      decide: (orgId: string, approvalId: string, body: z.input<typeof decideApprovalRequest>) =>
        post<{ approved: boolean; scopeApplied: string | null }>(`${org(orgId)}/approvals/${approvalId}/decide`, body),
      batchApprove: (orgId: string, approvalIds: string[]) => post<{ approved: string[]; skipped: Array<{ id: string; reason: string }> }>(`${org(orgId)}/approvals/batch`, { approvalIds }),
      answer: (orgId: string, approvalId: string, answer: string) => post<{ answered: true }>(`${org(orgId)}/agent-questions/${approvalId}/answer`, { answer }),
      oneTapPreview: (token: string) => get<OneTapPreview>("/api/approvals/one-tap", { token }),
      oneTapRedeem: (token: string) => post<{ approved: boolean; scopeApplied: string | null }>("/api/approvals/one-tap", { token })
    },
    plans: {
      list: (orgId: string) => get<{ plans: PlanSummary[] }>(`${org(orgId)}/plans`),
      create: (orgId: string, body: z.input<typeof createPlanRequest>) => post<{ plan: Plan; sessionId: string }>(`${org(orgId)}/plans`, body),
      get: (orgId: string, planId: string) => get<{ plan: Plan }>(`${org(orgId)}/plans/${planId}`),
      approve: (orgId: string, planId: string) => post<{ plan: Plan }>(`${org(orgId)}/plans/${planId}/approve`),
      cancel: (orgId: string, planId: string) => post<{ plan: Plan }>(`${org(orgId)}/plans/${planId}/cancel`),
      retryStep: (orgId: string, planId: string, nodeId: string) => post<{ plan: Plan }>(`${org(orgId)}/plans/${planId}/nodes/${nodeId}/retry`),
      reassignStep: (orgId: string, planId: string, nodeId: string, agentId: string) => post<{ plan: Plan }>(`${org(orgId)}/plans/${planId}/nodes/${nodeId}/reassign`, { agentId })
    },
    artifacts: {
      list: (orgId: string, query: ListArtifactsQuery = {}) => get<Page<Artifact>>(`${org(orgId)}/artifacts`, query as Query),
      get: (orgId: string, artifactId: string) => get<ArtifactDetail>(`${org(orgId)}/artifacts/${artifactId}`),
      review: (orgId: string, artifactId: string, body: ReviewArtifactRequest) =>
        post<{ artifact: ArtifactDetail; followUpRunId: string | null }>(`${org(orgId)}/artifacts/${artifactId}/review`, body)
    },
    settings: {
      policy: (orgId: string, agentId?: string) => get<AgentPolicyView>(`${org(orgId)}/settings/agent-policy`, { agentId }),
      updatePolicy: (orgId: string, body: UpdateAgentPolicyRequest) => patch<PolicyRecord>(`${org(orgId)}/settings/agent-policy`, body)
    },
    integrations: {
      list: (orgId: string) => get<{ sandboxEnabled: boolean; integrations: Integration[] }>(`${org(orgId)}/integrations`),
      get: (orgId: string, provider: string) => get<Integration>(`${org(orgId)}/integrations/${encodeURIComponent(provider)}`),
      connect: (orgId: string, provider: string, body: ConnectIntegrationRequest) => post<Integration>(`${org(orgId)}/integrations/${encodeURIComponent(provider)}/connect`, body),
      disconnect: (orgId: string, provider: string) => post<Integration>(`${org(orgId)}/integrations/${encodeURIComponent(provider)}/disconnect`),
      check: (orgId: string, provider: string) => post<Integration>(`${org(orgId)}/integrations/${encodeURIComponent(provider)}/check`),
      oauthUrl: (orgId: string, provider: string) => `${base}${org(orgId)}/integrations/${encodeURIComponent(provider)}/oauth`
    },
    memory: {
      list: (orgId: string, query: { status?: "active" | "proposed"; scope?: string; q?: string } = {}) =>
        get<{ memories: Memory[]; scopes: MemoryScopeOption[] }>(`${org(orgId)}/memory`, query),
      create: (orgId: string, body: CreateMemoryRequest) => post<{ memory: Memory; replaced: string | null }>(`${org(orgId)}/memory`, body),
      update: (orgId: string, memoryId: string, body: UpdateMemoryRequest) => patch<{ memory: Memory }>(`${org(orgId)}/memory/${memoryId}`, body),
      remove: (orgId: string, memoryId: string) => del<{ deleted: true }>(`${org(orgId)}/memory/${memoryId}`)
    },
    conversations: {
      list: (orgId: string) => get<Thread[]>(`${org(orgId)}/conversations`),
      create: (orgId: string, title?: string) => post<Thread>(`${org(orgId)}/conversations`, { title }),
      messages: (orgId: string, threadId: string) => get<Message[]>(`${org(orgId)}/conversations/${threadId}/messages`),
      /** POST with a streamed SSE body; calls onMessage for each message until `end`. */
      send: async (orgId: string, threadId: string, body: string, onMessage: (message: ConversationStreamMessage) => void, page?: PageContext) => {
        const res = await doFetch(`${base}${org(orgId)}/conversations/${threadId}/messages`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ body, page })
        });
        if (!res.ok || !res.body) {
          const json = (await res.json().catch(() => null)) as ApiErrorBody | null;
          throw new ApiError(res.status, json?.error.code ?? "INTERNAL", json?.error.message ?? "Send failed", json?.error.details, json?.error.requestId);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let index: number;
          while ((index = buffer.indexOf("\n\n")) >= 0) {
            const block = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            const data = block.split("\n").filter((line) => line.startsWith("data: ")).map((line) => line.slice(6)).join("");
            if (data) onMessage(JSON.parse(data) as ConversationStreamMessage);
          }
        }
      }
    }
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
