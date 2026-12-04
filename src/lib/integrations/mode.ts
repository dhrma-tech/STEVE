import { prisma } from "@/lib/db/client";
import { getOrgCredential, integrationSettings } from "@/lib/security/vault";
import { classifyToolCall, summarizeToolCall } from "@/lib/agents/policy/risk";
import { redactSecrets } from "@/lib/agents/policy/sanitize";
import type { AgentTool, ToolContext } from "@/lib/agents/tools/types";
import { integrationFor, integrationForTool, type IntegrationProvider } from "./catalog";

/**
 * How an integration runs for a company:
 *
 *   live     its credentials are set (company vault, or an env fallback where allowed): tools call the real API.
 *   sandbox  no credentials, and sandbox mode is on: reads say nothing is connected, and every action (send an
 *            email, create a Stripe product, open a PR...) is recorded as a sandbox action the founder can see under
 *            Settings → Integrations. Nothing leaves STEVE, and every result says so.
 *   off      no credentials and sandbox mode is off (the production default): tools answer "not configured".
 *
 * Sandbox mode is on by default outside production; INTEGRATIONS_SANDBOX=on|off overrides it (for example on a
 * demo deployment). Approval gates apply the same way in every mode: a sandbox email still waits for a person.
 */

export type IntegrationMode = "live" | "sandbox" | "off";

export function sandboxEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.INTEGRATIONS_SANDBOX?.trim().toLowerCase();
  if (value === "on" || value === "1" || value === "true") return true;
  if (value === "off" || value === "0" || value === "false") return false;
  return env.NODE_ENV !== "production";
}

/** Whether every required credential and setting is present for this company. */
export async function isConfigured(orgId: string, entry: IntegrationProvider): Promise<boolean> {
  for (const credential of entry.credentials.filter((c) => c.required)) {
    if (!(await getOrgCredential(orgId, entry.provider, credential.field, credential.envVar))) return false;
  }
  const required = entry.settings.filter((s) => s.required);
  if (required.length) {
    const settings = await integrationSettings(orgId, entry.provider);
    for (const setting of required) {
      const own = typeof settings[setting.field] === "string" && (settings[setting.field] as string).trim();
      const fallback = setting.envVar && (process.env.ALLOW_GLOBAL_TOOL_CREDENTIALS === "1" || process.env.NODE_ENV !== "production") ? process.env[setting.envVar]?.trim() : "";
      if (!own && !fallback) return false;
    }
  }
  return true;
}

export async function integrationMode(orgId: string, provider: string): Promise<IntegrationMode> {
  const entry = integrationFor(provider);
  if (!entry) return "off";
  if (await isConfigured(orgId, entry)) return "live";
  return sandboxEnabled() ? "sandbox" : "off";
}

/** The company's row for a provider (one per provider), created on first use. */
export async function integrationRow(orgId: string, provider: string) {
  const existing = await prisma.integration.findFirst({ where: { organizationId: orgId, provider }, orderBy: { createdAt: "asc" } });
  if (existing) return existing;
  const entry = integrationFor(provider);
  return prisma.integration.upsert({
    where: { organizationId_provider_externalId: { organizationId: orgId, provider, externalId: provider } },
    update: {},
    create: { organizationId: orgId, provider, externalId: provider, status: "not_connected", mode: "off", displayName: entry?.label ?? provider, configJson: "{}" }
  });
}

/** Record what an agent did through an integration (sandbox actions, and live outside actions), for Settings → Integrations. */
export async function recordIntegrationAction(params: {
  ctx: ToolContext;
  provider: string;
  toolName: string;
  input: Record<string, unknown>;
  mode: IntegrationMode;
  status: "sandbox_recorded" | "completed" | "failed";
  output?: string;
}): Promise<string> {
  const row = await integrationRow(params.ctx.orgId, params.provider);
  const event = await prisma.integrationEvent.create({
    data: {
      organizationId: params.ctx.orgId,
      integrationId: row.id,
      eventType: `${params.mode === "sandbox" ? "sandbox" : "action"}.${params.toolName}`,
      status: params.status,
      payloadJson: JSON.stringify({
        tool: params.toolName,
        summary: summarizeToolCall(params.toolName, params.input),
        input: redactedInput(params.input),
        output: params.output ? redactSecrets(params.output).slice(0, 2000) : null,
        agentId: params.ctx.agentId,
        sessionId: params.ctx.sessionId
      })
    }
  });
  return event.id;
}

/** The call's arguments with known secrets masked, capped in size. */
function redactedInput(input: Record<string, unknown>): unknown {
  const text = redactSecrets(JSON.stringify(input));
  if (text.length > 8000) return { truncated: text.slice(0, 8000) };
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { redacted: text };
  }
}

/**
 * Wrap an integration tool so it follows the company's mode. Live calls go through unchanged (outside actions are
 * also logged); sandbox calls never touch the network.
 */
export function withIntegrationMode(tool: AgentTool): AgentTool {
  const entry = integrationForTool(tool.definition.name);
  if (!entry) return tool;
  const name = tool.definition.name;
  const reads = classifyToolCall(name, {}) === "read" && name !== "supabase_run_query";
  return {
    definition: tool.definition,
    async execute(input, ctx) {
      // A deploy hook URL is its own credential: it always fires for real once a person approved it.
      const mode = name === "vercel_trigger_deploy" ? "live" : await integrationMode(ctx.orgId, entry.provider);
      if (mode !== "sandbox") {
        const output = await tool.execute(input, ctx);
        const risk = classifyToolCall(name, input);
        if (mode === "live" && risk !== "read") {
          await recordIntegrationAction({ ctx, provider: entry.provider, toolName: name, input, mode, status: /^Error\b/.test(output) ? "failed" : "completed", output });
        }
        return output;
      }
      const risk = classifyToolCall(name, input);
      if (reads || risk === "read") {
        return `[sandbox] ${entry.label} is not connected for this company, so there is no live data to read. Work from what you know, and say that ${entry.label} data was not available. The founder can connect it under Settings → Integrations.`;
      }
      const recordId = await recordIntegrationAction({ ctx, provider: entry.provider, toolName: name, input, mode, status: "sandbox_recorded" });
      return `[sandbox] Recorded, not sent: ${summarizeToolCall(name, input)}. ${entry.label} has no credentials for this company, so nothing left STEVE; the founder can see this action under Settings → Integrations (sandbox record ${recordId}). Report it as a sandbox action, not as done.`;
    }
  };
}
