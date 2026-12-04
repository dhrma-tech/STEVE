import { AppError } from "@/lib/utils/error";

const TRUTHY = new Set(["1", "true", "yes", "on"]);

function isOn(value: string | undefined): boolean {
  return TRUTHY.has((value ?? "").trim().toLowerCase());
}

/** Global kill switch: while on, no agent run may start or continue. */
export function isAgentExecutionPaused(env: NodeJS.ProcessEnv = process.env): boolean {
  return isOn(env.AGENTS_PAUSED);
}

export class AgentsPausedError extends AppError {
  constructor(message = "Agent execution is paused by an administrator (AGENTS_PAUSED).") {
    super(message, 503, "AGENTS_PAUSED");
    this.name = "AgentsPausedError";
  }
}

export function assertAgentsNotPaused(env: NodeJS.ProcessEnv = process.env): void {
  if (isAgentExecutionPaused(env)) throw new AgentsPausedError();
}
