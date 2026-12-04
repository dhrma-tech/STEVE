import { requireOrgMember } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";
import { deleteOrgCredentials, getOrgCredential, integrationSettings, readOrgCredential, setOrgCredential } from "@/lib/security/vault";
import { audit } from "@/lib/security/audit";
import { assertPublicUrl } from "@/lib/security/outbound-url";
import { oauthAvailable } from "@/lib/integrations/oauth";
import { buildToolset } from "@/lib/agents/tools/registry";
import { defaultLimits, RunBudget } from "@/lib/agents/policy/limits";
import { NotFoundError, ValidationError } from "@/lib/utils/error";
import type { Integration, IntegrationAction } from "@/contracts/domain";
import { INTEGRATIONS, integrationFor, type IntegrationProvider } from "./catalog";
import { integrationMode, integrationRow, sandboxEnabled } from "./mode";

/**
 * Integrations as the founder sees them: what each one unlocks, whether it is live or in sandbox, what agents did
 * through it, and connect / check / disconnect. Nothing here invents a status: the mode comes from the credentials
 * that are actually stored (src/lib/integrations/mode.ts), and "check" calls the provider.
 */

const ACTION_LIMIT = 20;

function parseObject(json: string | null): Record<string, unknown> {
  if (!json) return {};
  try {
    const value = JSON.parse(json) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const envAllowed = () => process.env.ALLOW_GLOBAL_TOOL_CREDENTIALS === "1" || process.env.NODE_ENV !== "production";

async function view(orgId: string, entry: IntegrationProvider): Promise<Integration> {
  const row = await prisma.integration.findFirst({ where: { organizationId: orgId, provider: entry.provider }, orderBy: { createdAt: "asc" } });
  const [mode, settings, events] = await Promise.all([
    integrationMode(orgId, entry.provider),
    integrationSettings(orgId, entry.provider),
    row
      ? prisma.integrationEvent.findMany({
          where: { integrationId: row.id, OR: [{ eventType: { startsWith: "sandbox." } }, { eventType: { startsWith: "action." } }] },
          orderBy: { createdAt: "desc" },
          take: ACTION_LIMIT
        })
      : Promise.resolve([])
  ]);
  const credentials = await Promise.all(
    entry.credentials.map(async (credential) => {
      const stored = !!(await readOrgCredential(orgId, entry.provider, credential.field));
      const fromEnvironment = !stored && envAllowed() && !!process.env[credential.envVar]?.trim();
      return { field: credential.field, label: credential.label, required: credential.required, stored, fromEnvironment };
    })
  );
  const config = parseObject(row?.configJson ?? null);
  const lastCheck = config.lastCheck && typeof config.lastCheck === "object" ? (config.lastCheck as { ok?: unknown; message?: unknown; at?: unknown }) : null;
  const actions: IntegrationAction[] = events.map((event) => {
    const payload = parseObject(event.payloadJson);
    return {
      id: event.id,
      tool: typeof payload.tool === "string" ? payload.tool : event.eventType.replace(/^(sandbox|action)\./, ""),
      summary: typeof payload.summary === "string" ? payload.summary : event.eventType,
      mode: event.eventType.startsWith("sandbox.") ? "sandbox" : "live",
      status: event.status === "failed" ? "failed" : event.status === "sandbox_recorded" ? "recorded" : "completed",
      sessionId: typeof payload.sessionId === "string" ? payload.sessionId : null,
      createdAt: event.createdAt.toISOString()
    };
  });
  return {
    provider: entry.provider,
    label: entry.label,
    category: entry.category,
    description: entry.description,
    departments: entry.departments,
    tools: entry.tools,
    mode,
    oauth: oauthAvailable(entry.provider),
    credentials,
    settings: entry.settings.map((setting) => ({
      field: setting.field,
      label: setting.label,
      kind: setting.kind,
      required: setting.required,
      placeholder: setting.placeholder ?? null,
      value: typeof settings[setting.field] === "string" ? (settings[setting.field] as string) : null
    })),
    lastCheck:
      lastCheck && typeof lastCheck.ok === "boolean" && typeof lastCheck.at === "string"
        ? { ok: lastCheck.ok, message: typeof lastCheck.message === "string" ? lastCheck.message : "", at: lastCheck.at }
        : null,
    actions
  };
}

function entryOrThrow(provider: string): IntegrationProvider {
  const entry = integrationFor(provider);
  if (!entry) throw new NotFoundError("No such integration.");
  return entry;
}

/** Every integration with its mode. Members may look; only admins change anything. */
export async function listIntegrations(orgId: string): Promise<{ sandboxEnabled: boolean; integrations: Integration[] }> {
  await requireOrgMember(orgId);
  return { sandboxEnabled: sandboxEnabled(), integrations: await Promise.all(INTEGRATIONS.map((entry) => view(orgId, entry))) };
}

export async function getIntegration(orgId: string, provider: string): Promise<Integration> {
  await requireOrgMember(orgId);
  return view(orgId, entryOrThrow(provider));
}

/** Store credentials (encrypted, never returned) and settings. URL settings must be public addresses. */
export async function connectIntegration(params: {
  orgId: string;
  provider: string;
  userId: string;
  credentials: Record<string, string>;
  settings: Record<string, string>;
}): Promise<Integration> {
  const entry = entryOrThrow(params.provider);
  const row = await integrationRow(params.orgId, entry.provider);
  const unknown = [
    ...Object.keys(params.credentials).filter((field) => !entry.credentials.some((c) => c.field === field)),
    ...Object.keys(params.settings).filter((field) => !entry.settings.some((s) => s.field === field))
  ];
  if (unknown.length) throw new ValidationError(`Unknown field for ${entry.label}: ${unknown.join(", ")}.`, { fieldErrors: Object.fromEntries(unknown.map((f) => [f, ["Unknown field."]])) });

  const nextSettings: Record<string, string> = {};
  for (const setting of entry.settings) {
    const value = params.settings[setting.field]?.trim();
    if (value === undefined) continue;
    if (!value) continue;
    if (setting.kind === "url") await assertPublicUrl(value);
    if (setting.kind === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) {
      throw new ValidationError("That is not an email address.", { fieldErrors: { [setting.field]: ["That is not an email address."] } });
    }
    nextSettings[setting.field] = value.slice(0, 500);
  }
  for (const [field, value] of Object.entries(params.credentials)) {
    if (value.trim()) await setOrgCredential({ orgId: params.orgId, provider: entry.provider, field, value: value.trim(), integrationId: row.id, userId: params.userId });
  }
  const config = { ...parseObject(row.configJson), ...nextSettings };
  await prisma.integration.update({ where: { id: row.id }, data: { configJson: JSON.stringify(config) } });
  const mode = await integrationMode(params.orgId, entry.provider);
  await prisma.integration.update({
    where: { id: row.id },
    data: { status: mode === "live" ? "connected" : "not_connected", mode, errorMessage: null }
  });
  await prisma.integrationEvent.create({
    data: {
      organizationId: params.orgId,
      integrationId: row.id,
      eventType: `${entry.provider}.connected`,
      status: mode,
      payloadJson: JSON.stringify({ credentialsStored: Object.keys(params.credentials).filter((f) => params.credentials[f]?.trim()), settings: Object.keys(nextSettings) })
    }
  });
  await audit({ orgId: params.orgId, actorUserId: params.userId, action: "integration.connected", targetType: "integration", targetId: entry.provider, metadata: { settings: Object.keys(nextSettings), mode } });
  return view(params.orgId, entry);
}

/** Forget the company's credentials and settings for this integration (env fallbacks, if any, still apply). */
export async function disconnectIntegration(params: { orgId: string; provider: string; userId: string }): Promise<Integration> {
  const entry = entryOrThrow(params.provider);
  const row = await integrationRow(params.orgId, entry.provider);
  await deleteOrgCredentials(params.orgId, entry.provider);
  await prisma.integration.update({ where: { id: row.id }, data: { configJson: "{}", status: "not_connected", mode: "off", errorMessage: null } });
  await prisma.integrationEvent.create({ data: { organizationId: params.orgId, integrationId: row.id, eventType: `${entry.provider}.disconnected`, status: "disconnected", payloadJson: "{}" } });
  await audit({ orgId: params.orgId, actorUserId: params.userId, action: "integration.disconnected", targetType: "integration", targetId: entry.provider });
  return view(params.orgId, entry);
}

/**
 * Prove the credentials work by running the integration's own read tool against the provider. In sandbox mode there
 * is nothing to call; the result says so.
 */
export async function checkIntegration(params: { orgId: string; provider: string; userId: string; agentId?: string }): Promise<Integration> {
  const entry = entryOrThrow(params.provider);
  const row = await integrationRow(params.orgId, entry.provider);
  const mode = await integrationMode(params.orgId, entry.provider);
  let result: { ok: boolean; message: string };
  if (mode !== "live") {
    result = { ok: false, message: mode === "sandbox" ? "No credentials: running in sandbox. Agents' actions are recorded here and nothing is sent." : "Not connected." };
  } else if (!entry.checkTool) {
    const stored = await Promise.all(entry.credentials.filter((c) => c.required).map((c) => getOrgCredential(params.orgId, entry.provider, c.field, c.envVar)));
    result = { ok: stored.every(Boolean), message: `${entry.label} has no read-only call to test with; its credentials are stored and are used the first time an agent needs them.` };
  } else {
    const tool = toolByName(entry.checkTool.name);
    // A read outside any run: its own one-call scope, read-only mode.
    const scope = { tree: { rootRunId: "integration-check", rootSessionId: "integration-check", budget: new RunBudget(defaultLimits()), grants: new Set<string>() }, depth: 0, callChain: [], mode: "sandbox_only" as const };
    let output: string;
    try {
      output = tool ? await tool.execute(entry.checkTool.input, { orgId: params.orgId, agentId: params.agentId ?? "integration-check", sessionId: "integration-check", skillKeys: [], scope }) : "Error: no check tool";
    } catch (error) {
      output = `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
    const failed = /^(Error\b|.*not configured)/i.test(output.trim());
    result = { ok: !failed, message: failed ? output.slice(0, 300) : `${entry.label} answered: credentials work.` };
  }
  const config = { ...parseObject(row.configJson), lastCheck: { ...result, at: new Date().toISOString() } };
  await prisma.integration.update({
    where: { id: row.id },
    data: { configJson: JSON.stringify(config), lastCheckedAt: new Date(), errorMessage: result.ok ? null : result.message.slice(0, 500), mode, status: mode === "live" ? (result.ok ? "connected" : "error") : "not_connected" }
  });
  return view(params.orgId, entry);
}

/** Look a tool up by name across every integration (the check runs it outside any agent). */
function toolByName(name: string) {
  const all = buildToolset(["github-repository", "vercel-preview", "postiz-social", "email-outbound", "stripe-billing", "apify-scraping", "monitoring-ops", "supabase-database", "support-inbox"]);
  return all.find((tool) => tool.definition.name === name) ?? null;
}
