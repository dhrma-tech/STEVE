import type { AgentTool } from "./types";
import { webSearchTool } from "./web-search";
import { readFileTool, writeFileTool, listFilesTool, deleteFileTool } from "./file-ops";
import { githubListReposTool, githubReadFileTool, githubCreateBranchTool, githubPushFileTool, githubCreatePrTool } from "./github";
import { vercelListDeploymentsTool, vercelGetDeploymentTool, vercelTriggerDeployTool } from "./vercel";
import { postizCreatePostTool, postizSchedulePostTool, postizListPostsTool } from "./postiz";
import { askAgentTool, askUserTool, delegateAgentTool, delegateManyTool, finishRunTool } from "./delegate-agent";
import { proposePlanTool } from "./plan-tools";
import { classifyToolCall } from "../policy/risk";
import { memoryStoreTool, memoryRetrieveTool, memoryListTool, searchKnowledgeTool } from "./memory";
import { createTaskTool, updateTaskTool, assignTaskTool } from "./create-task";
import { emailSendTool, emailListSentTool } from "./email";
import { stripeListProductsTool, stripeCreateProductTool, stripeCreatePriceTool, stripeCreatePaymentLinkTool } from "./stripe";
import { apifySearchProspectsTool, apifyRunActorTool } from "./apify";
import { posthogGetEventsTool, sentryListIssuesTool } from "./monitoring";
import { supabaseListTablesTool, supabaseRunQueryTool, supabaseCreateBucketTool } from "./supabase";
import { supportListThreadsTool, supportCreateThreadTool, supportReplyToThreadTool } from "./support";
import { withIntegrationMode } from "@/lib/integrations/mode";

export type ToolsetOptions = {
  /**
   * The run's kind (see Run.kind). Most kinds get the agent's full toolset. The rest look but do not touch:
   * - consult (an `ask_agent` question): read-only, no delegation, no questions to people;
   * - plan (the Chief of Staff planning a goal): read-only plus consulting teammates, asking the founder and `propose_plan`;
   * - review (the Reviewer checking a step): read-only plus `finish_run` for the verdict;
   * - plan_report (the Chief of Staff's report to the founder): read-only.
   */
  kind?: string;
};

/**
 * Builds the toolset for an agent based on its skill keys.
 * Always-on tools are included unconditionally; integration tools
 * are gated behind the corresponding skill key.
 */
export function buildToolset(skillKeys: string[], options: ToolsetOptions = {}): AgentTool[] {
  const all = buildFullToolset(skillKeys);
  const readOnly = all.filter((tool) => classifyToolCall(tool.definition.name) === "read" && tool !== askUserTool && tool !== finishRunTool);
  switch (options.kind) {
    case "consult":
    case "plan_report":
    case "briefing":
      return readOnly;
    case "plan":
      return [...readOnly, askAgentTool, askUserTool, proposePlanTool];
    case "review":
      return [...readOnly, finishRunTool];
    default:
      return all;
  }
}

function buildFullToolset(skillKeys: string[]): AgentTool[] {
  const tools: AgentTool[] = [
    // Always available
    webSearchTool,
    readFileTool,
    writeFileTool,
    listFilesTool,
    deleteFileTool,
    delegateAgentTool,
    delegateManyTool,
    askAgentTool,
    askUserTool,
    finishRunTool,
    memoryStoreTool,
    memoryRetrieveTool,
    memoryListTool,
    searchKnowledgeTool,
    createTaskTool,
    updateTaskTool,
    assignTaskTool
  ];

  if (skillKeys.includes("github-repository")) {
    tools.push(
      githubListReposTool,
      githubReadFileTool,
      githubCreateBranchTool,
      githubPushFileTool,
      githubCreatePrTool
    );
  }

  if (skillKeys.includes("vercel-preview")) {
    tools.push(vercelListDeploymentsTool, vercelGetDeploymentTool, vercelTriggerDeployTool);
  }

  if (skillKeys.includes("postiz-social")) {
    tools.push(postizCreatePostTool, postizSchedulePostTool, postizListPostsTool);
  }

  if (skillKeys.includes("email-outbound")) {
    tools.push(emailSendTool, emailListSentTool);
  }

  if (skillKeys.includes("stripe-billing")) {
    tools.push(stripeListProductsTool, stripeCreateProductTool, stripeCreatePriceTool, stripeCreatePaymentLinkTool);
  }

  if (skillKeys.includes("apify-scraping")) {
    tools.push(apifySearchProspectsTool, apifyRunActorTool);
  }

  if (skillKeys.includes("monitoring-ops")) {
    tools.push(posthogGetEventsTool, sentryListIssuesTool);
  }

  if (skillKeys.includes("supabase-database")) {
    tools.push(supabaseListTablesTool, supabaseRunQueryTool, supabaseCreateBucketTool);
  }

  if (skillKeys.includes("support-inbox")) {
    tools.push(supportListThreadsTool, supportCreateThreadTool, supportReplyToThreadTool);
  }

  // Integration tools follow the company's mode: live with credentials, recorded sandbox actions without
  // (src/lib/integrations/mode.ts). STEVE's own tools are returned as they are.
  return tools.map(withIntegrationMode);
}

const ALL_SKILLS = ["github-repository", "vercel-preview", "postiz-social", "email-outbound", "stripe-billing", "apify-scraping", "monitoring-ops", "supabase-database", "support-inbox"];

/** Any tool by name, whatever skills an agent has (for checks outside a run: approval edits, integration checks). */
export function toolByName(name: string): AgentTool | null {
  return buildFullToolset(ALL_SKILLS).find((tool) => tool.definition.name === name) ?? (name === "propose_plan" ? proposePlanTool : null);
}

export type { AgentTool, ToolContext, ToolDefinition } from "./types";
