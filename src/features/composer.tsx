"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { DepartmentSlug } from "@/contracts/domain";
import { api, errorMessage } from "@/lib/client/api";
import { useDepartments } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { cn } from "@/ui/cn";
import { toast } from "@/ui/toast";

/**
 * The command line: write what you want; send it to one department as a run, or to the Chief of Staff as a goal
 * (a plan across departments, which waits for your approval). Cmd/Ctrl+Enter sends.
 */
export function Composer({ companyId, department: fixed, placeholder, className, autoFocus, seed }: { companyId: string; department?: DepartmentSlug; placeholder?: string; className?: string; autoFocus?: boolean; /** Text to put in the box (a suggestion the founder picked); a new object each time. */ seed?: { text: string } }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const departments = useDepartments(companyId);
  const [text, setText] = useState("");
  const [target, setTarget] = useState<"goal" | DepartmentSlug>(fixed ?? "goal");
  const [busy, setBusy] = useState(false);
  const ready = text.trim().length >= 3;
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!seed) return;
    setText(seed.text);
    box.current?.focus();
    box.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [seed]);

  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      if (target === "goal") {
        const { plan } = await api.plans.create(companyId, { goal: text.trim() });
        void queryClient.invalidateQueries({ queryKey: ["plans", companyId] });
        router.push(`/c/${companyId}/plans/${plan.id}`);
      } else {
        const run = await api.runs.start(companyId, { instruction: text.trim(), department: target });
        void queryClient.invalidateQueries({ queryKey: ["runs", companyId] });
        router.push(`/c/${companyId}/work/${run.id}`);
      }
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      className={cn("rounded-panel border border-field/50 bg-surface transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15", className)}
    >
      <label htmlFor="composer" className="sr-only">
        What should the team do?
      </label>
      <textarea
        id="composer"
        ref={box}
        autoFocus={autoFocus}
        value={text}
        rows={2}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void send();
          }
        }}
        placeholder={placeholder ?? "What should the team do? “Prepare the launch of our beta” or “Draft the onboarding emails”"}
        className="block w-full resize-none bg-transparent px-4 pt-3 text-[1rem] leading-relaxed text-ink placeholder:text-ink-3 focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-2 px-3 pb-3 pt-1">
        {fixed ? null : (
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto" role="radiogroup" aria-label="Send to">
            <Chip active={target === "goal"} onClick={() => setTarget("goal")}>
              Plan a goal
            </Chip>
            {(departments.data ?? []).map((department) => (
              <Chip key={department.slug} active={target === department.slug} onClick={() => setTarget(department.slug)}>
                {department.name}
              </Chip>
            ))}
          </div>
        )}
        <div className={cn("flex items-center gap-2", fixed && "ml-auto")}>
          <span className="hidden text-micro text-ink-3 sm:inline">⌘ Enter</span>
          <Button type="submit" variant="primary" size="sm" busy={busy} disabled={!ready} aria-label={target === "goal" ? "Plan this goal" : "Hand off"}>
            <ArrowUp size={14} aria-hidden />
            {target === "goal" ? "Plan" : "Hand off"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "h-7 shrink-0 rounded-full border px-2.5 text-small transition-colors",
        active ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink-2 hover:border-line-strong hover:text-ink"
      )}
    >
      {children}
    </button>
  );
}
