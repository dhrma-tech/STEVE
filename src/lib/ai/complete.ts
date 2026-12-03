import { prisma } from "@/lib/db/client";
import { anthropicApiKey, createAnthropic } from "@/lib/ai/anthropic-client";
import { supportsEffort, supportsServerFallback, tierConfig, type ModelTier } from "@/lib/ai/model-tiers";
import { ModelRefusalError, withRetry } from "@/lib/agents/engine/models";
import { estimateCostCents } from "@/lib/agents/policy/pricing";
import { AppError } from "@/lib/utils/error";

/**
 * Single-shot text generation (Cofounder chat replies, the business plan) through the same Anthropic path as agent
 * runs: model tiers and effort from configuration, retries and the circuit breaker, refusal fallback, and a usage
 * record so the spend shows up next to agent work. No tools.
 */

export class ModelNotConfiguredError extends AppError {
  constructor() {
    super("No model is configured. Set ANTHROPIC_API_KEY (or DEMO_MODEL=scripted in development).", 501, "NOT_CONFIGURED");
    this.name = "ModelNotConfiguredError";
  }
}

export type CompleteMessage = { role: "user" | "assistant"; content: string };

export type CompleteResult = {
  text: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costCents: number;
};

export function modelConfigured(): boolean {
  return anthropicApiKey() !== null;
}

export async function completeText(params: {
  orgId: string;
  tier: ModelTier;
  system: string;
  messages: CompleteMessage[];
  /** Usage record source, e.g. `chat:<threadId>` or `setup:<orgId>`. */
  usageSource: string;
  maxTokens?: number;
  onText?: (delta: string) => void;
}): Promise<CompleteResult> {
  const apiKey = anthropicApiKey();
  if (!apiKey) throw new ModelNotConfiguredError();
  const config = tierConfig(params.tier);

  const call = (modelId: string) =>
    withRetry(`anthropic:${modelId}`, async () => {
      const client = createAnthropic(apiKey);
      const body: Record<string, unknown> = {
        model: modelId,
        max_tokens: params.maxTokens ?? 16000,
        system: [{ type: "text", text: params.system, cache_control: { type: "ephemeral" } }],
        messages: params.messages
      };
      const betas: string[] = [];
      if (config.effort && supportsEffort(modelId)) body.output_config = { effort: config.effort };
      if (supportsServerFallback(modelId)) {
        betas.push("server-side-fallback-2026-07-01");
        body.fallbacks = "default";
      }
      if (betas.length) body.betas = betas;
      let text = "";
      const stream = client.beta.messages.stream(body as unknown as Parameters<typeof client.beta.messages.stream>[0]);
      stream.on("text", (delta: string) => {
        text += delta;
        params.onText?.(delta);
      });
      const message = (await stream.finalMessage()) as unknown as {
        model?: string;
        stop_reason: string | null;
        stop_details?: { category?: string | null; explanation?: string | null } | null;
        usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
      };
      if (message.stop_reason === "refusal") {
        throw new ModelRefusalError(message.stop_details?.category ?? null, message.stop_details?.explanation ?? null);
      }
      return { text, message };
    });

  let result;
  try {
    result = await call(config.modelId);
  } catch (error) {
    if (config.fallbackModelId && config.fallbackModelId !== config.modelId && !(error instanceof ModelRefusalError) && (error as Error).name === "TransientModelError") {
      result = await call(config.fallbackModelId);
    } else {
      throw error;
    }
  }

  const modelId = result.message.model ?? config.modelId;
  const usage = result.message.usage ?? {};
  const costCents = estimateCostCents({
    modelId,
    provider: "anthropic",
    inputTokens: usage.input_tokens ?? 0,
    outputTokens: usage.output_tokens ?? 0,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0
  });
  await prisma.usageRecord.create({
    data: {
      organizationId: params.orgId,
      category: "tokens",
      quantity: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0),
      unit: "tokens",
      costCents: Math.ceil(costCents),
      sourceId: params.usageSource,
      occurredAt: new Date()
    }
  });
  return { text: result.text, modelId, inputTokens: usage.input_tokens ?? 0, outputTokens: usage.output_tokens ?? 0, costCents };
}
