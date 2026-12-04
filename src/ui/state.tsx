import type { RunStatus, WaitingFor } from "@/contracts/domain";
import { cn } from "./cn";

/** Visual state of anything that runs: running, needs you, waiting, done, failed, neutral. */
export type Tone = "running" | "needs" | "wait" | "done" | "fail" | "neutral";

const TONE: Record<Tone, { text: string; bg: string; dot: string }> = {
  running: { text: "text-accent-strong", bg: "bg-accent-soft", dot: "bg-accent" },
  needs: { text: "text-needs", bg: "bg-needs-soft", dot: "bg-needs" },
  wait: { text: "text-wait", bg: "bg-wait-soft", dot: "bg-wait" },
  done: { text: "text-done", bg: "bg-done-soft", dot: "bg-done" },
  fail: { text: "text-fail", bg: "bg-fail-soft", dot: "bg-fail" },
  neutral: { text: "text-ink-3", bg: "bg-surface-2", dot: "bg-ink-3" }
};

export function runTone(status: RunStatus | string, waitingFor?: WaitingFor): Tone {
  if (status === "running") return "running";
  if (status === "waiting_approval") return "needs";
  if (status === "queued" || status === "waiting_children") return waitingFor === "approval" || waitingFor === "input" ? "needs" : "wait";
  if (status === "completed") return "done";
  if (status === "failed") return "fail";
  return "neutral";
}

export function runLabel(status: RunStatus | string, waitingFor?: WaitingFor): string {
  if (status === "waiting_approval") return waitingFor === "input" ? "Needs your answer" : "Needs approval";
  if (status === "waiting_children") return "Waiting on teammates";
  if (status === "queued") return "Queued";
  if (status === "running") return "Working";
  if (status === "completed") return "Done";
  if (status === "failed") return "Failed";
  if (status === "cancelled") return "Stopped";
  return status.replace(/_/g, " ");
}

export function StateDot({ tone, className, label }: { tone: Tone; className?: string; label?: string }) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full", TONE[tone].dot, tone === "running" && "live-dot", className)}
    />
  );
}

export function StatePill({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-micro font-medium transition-colors duration-200", TONE[tone].bg, TONE[tone].text, className)}>
      <StateDot tone={tone} />
      {children}
    </span>
  );
}

export function RunState({ status, waitingFor, className }: { status: RunStatus | string; waitingFor?: WaitingFor; className?: string }) {
  return (
    <StatePill tone={runTone(status, waitingFor)} className={className}>
      {runLabel(status, waitingFor)}
    </StatePill>
  );
}

const RISK: Record<string, { tone: Tone; label: string }> = {
  read: { tone: "neutral", label: "Read" },
  write_internal: { tone: "neutral", label: "Internal write" },
  delegate: { tone: "wait", label: "Delegate" },
  external_write: { tone: "needs", label: "External change" },
  external_comms: { tone: "fail", label: "Contacts people" },
  spend: { tone: "fail", label: "Spends money" },
  destructive: { tone: "fail", label: "Destructive" },
  question: { tone: "needs", label: "Question" }
};

export function riskInfo(risk: string) {
  return RISK[risk] ?? { tone: "needs" as Tone, label: risk.replace(/_/g, " ") };
}

export function RiskBadge({ risk, className }: { risk: string; className?: string }) {
  const info = riskInfo(risk);
  return (
    <span className={cn("inline-flex h-5 items-center rounded border px-1.5 text-[0.6875rem] font-medium", TONE[info.tone].text, info.tone === "fail" ? "border-fail/40" : "border-line-strong", className)}>
      {info.label}
    </span>
  );
}

export function Badge({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-5 items-center rounded bg-surface-2 px-1.5 text-[0.6875rem] font-medium text-ink-2", className)}>{children}</span>;
}
