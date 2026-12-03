import Anthropic from "@anthropic-ai/sdk";

/**
 * The one place an Anthropic client is created. In development, `DEMO_MODEL=scripted` without an API key routes
 * requests to the in-process scripted transport (src/lib/ai/demo-transport.ts) at the HTTP boundary, so the demo and
 * end-to-end tests exercise the real SDK, streaming parser and engine. Production refuses the scripted transport.
 */

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

let transportOverride: FetchLike | null = null;

/** Replace the HTTP transport (tests and the demo). Pass null to restore the network. */
export function setModelTransport(fetchImpl: FetchLike | null) {
  transportOverride = fetchImpl;
}

export function usingScriptedModel(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV !== "production" && env.DEMO_MODEL?.trim() === "scripted" && !env.ANTHROPIC_API_KEY?.trim();
}

/** The API key to use, or null when no model is configured. The scripted demo model needs none. */
export function anthropicApiKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (key) return key;
  return usingScriptedModel(env) ? "scripted-demo-key" : null;
}

export function createAnthropic(apiKey: string): Anthropic {
  if (transportOverride) return new Anthropic({ apiKey, fetch: transportOverride as never, maxRetries: 0 });
  if (usingScriptedModel()) {
    // Loaded lazily so production bundles never reach for it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { scriptedTransport } = require("./demo-transport") as typeof import("./demo-transport");
    return new Anthropic({ apiKey, fetch: scriptedTransport() as never, maxRetries: 0 });
  }
  return new Anthropic({ apiKey });
}
