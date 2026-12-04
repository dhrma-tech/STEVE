"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CornerDownLeft, FileText, Moon, Pause, Play, Search, Workflow } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DepartmentSlug } from "@/contracts/domain";
import { api, errorMessage } from "@/lib/client/api";
import { keys, useDepartments, usePolicy } from "@/lib/client/queries";
import { cycleTheme } from "@/lib/client/theme";
import { cn } from "@/ui/cn";
import { Kbd } from "@/ui/kbd";
import { toast } from "@/ui/toast";
import { DepartmentGlyph } from "../department-glyph";
import { NAV } from "./nav";

type Item = { id: string; group: string; label: string; hint?: string; icon: React.ReactNode; run: () => void | Promise<void> };

/**
 * Cmd/Ctrl+K. Type to filter destinations and recent work; type an instruction to hand it to a department or to the
 * Chief of Staff as a goal.
 */
export function CommandPalette({ companyId, open, onOpenChange }: { companyId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const departments = useDepartments(companyId);
  const policy = usePolicy(companyId);
  const recentRuns = useQuery({ queryKey: ["palette-runs", companyId], queryFn: () => api.runs.list(companyId, { limit: 6 }), enabled: open });
  const recentOutputs = useQuery({ queryKey: ["palette-outputs", companyId], queryFn: () => api.artifacts.list(companyId, { limit: 6 }), enabled: open });

  useEffect(() => {
    if (open) {
      setText("");
      setActive(0);
    }
  }, [open]);

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const items = useMemo<Item[]>(() => {
    const q = text.trim();
    const lower = q.toLowerCase();
    const match = (label: string) => !lower || label.toLowerCase().includes(lower);
    const out: Item[] = [];
    const handoff: Item[] = [];

    if (q.length >= 3) {
      handoff.push({
        id: "goal",
        group: "Hand off",
        label: `Plan a goal: “${q}”`,
        hint: "Chief of Staff",
        icon: <Workflow size={15} />,
        run: async () => {
          const { plan } = await api.plans.create(companyId, { goal: q });
          await queryClient.invalidateQueries({ queryKey: ["plans", companyId] });
          go(`/c/${companyId}/plans/${plan.id}`);
        }
      });
      for (const department of departments.data ?? []) {
        handoff.push({
          id: `run-${department.slug}`,
          group: "Hand off",
          label: `Ask ${department.name}: “${q}”`,
          icon: <DepartmentGlyph slug={department.slug} size={15} />,
          run: async () => {
            const run = await api.runs.start(companyId, { instruction: q, department: department.slug as DepartmentSlug });
            await queryClient.invalidateQueries({ queryKey: ["runs", companyId] });
            go(`/c/${companyId}/work/${run.id}`);
          }
        });
      }
    }

    for (const nav of NAV) if (match(nav.label)) out.push({ id: `nav-${nav.key}`, group: "Go to", label: nav.label, hint: nav.shortcut, icon: <nav.icon size={15} />, run: () => go(nav.href(companyId)) });
    for (const department of departments.data ?? []) {
      if (match(department.name)) out.push({ id: `dept-${department.slug}`, group: "Departments", label: department.name, icon: <DepartmentGlyph slug={department.slug} size={15} />, run: () => go(`/c/${companyId}/team/${department.slug}`) });
    }
    for (const run of recentRuns.data?.items ?? []) {
      if (match(run.title)) out.push({ id: `runr-${run.id}`, group: "Recent work", label: run.title, hint: run.department?.name, icon: <DepartmentGlyph slug={run.department?.slug ?? ""} size={15} />, run: () => go(`/c/${companyId}/work/${run.id}`) });
    }
    for (const artifact of recentOutputs.data?.items ?? []) {
      if (match(artifact.title)) out.push({ id: `art-${artifact.id}`, group: "Recent outputs", label: artifact.title, hint: artifact.department?.name, icon: <FileText size={15} />, run: () => go(`/c/${companyId}/outputs/${artifact.id}`) });
    }
    if (match("theme")) out.push({ id: "theme", group: "Actions", label: "Switch theme (system, light, dark)", icon: <Moon size={15} />, run: () => { const t = cycleTheme(); toast(`Theme: ${t}`); } });
    const paused = policy.data?.org.agentsPaused ?? false;
    if (match(paused ? "resume agents" : "pause all agents")) {
      out.push({
        id: "pause",
        group: "Actions",
        label: paused ? "Resume agents" : "Pause all agents",
        icon: paused ? <Play size={15} /> : <Pause size={15} />,
        run: async () => {
          await api.settings.updatePolicy(companyId, { agentsPaused: !paused });
          await queryClient.invalidateQueries({ queryKey: keys.policy(companyId) });
          await queryClient.invalidateQueries({ queryKey: keys.overview(companyId) });
          toast(paused ? "Agents resumed." : "All agents paused. Running work stops at its next step.");
          onOpenChange(false);
        }
      });
    }
    // Matches first: Enter on a word that names a place goes there, it never starts work by accident.
    return [...out, ...handoff];
  }, [text, departments.data, recentRuns.data, recentOutputs.data, policy.data, companyId]);

  useEffect(() => setActive(0), [text]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const execute = async (item: Item | undefined) => {
    if (!item || busy) return;
    setBusy(true);
    try {
      await item.run();
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  let lastGroup = "";
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/20" />
        <Dialog.Content
          aria-describedby={undefined}
          className="enter fixed left-1/2 top-[10vh] z-50 w-[calc(100vw-24px)] max-w-xl -translate-x-1/2 overflow-hidden rounded-panel border border-line bg-surface shadow-float focus:outline-none"
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search size={16} className="text-ink-3" aria-hidden />
            <input
              autoFocus
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActive((i) => Math.min(items.length - 1, i + 1));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((i) => Math.max(0, i - 1));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  void execute(items[active]);
                }
              }}
              placeholder="Go to, or type what you want done…"
              aria-label="Command"
              role="combobox"
              aria-expanded
              aria-controls="palette-list"
              aria-activedescendant={items[active] ? `palette-${items[active]!.id}` : undefined}
              className="h-12 flex-1 bg-transparent text-body text-ink placeholder:text-ink-3 focus:outline-none"
            />
            {busy ? <span className="live-dot h-2 w-2 rounded-full bg-accent" aria-label="Working" /> : <Kbd>Esc</Kbd>}
          </div>
          <div ref={listRef} id="palette-list" role="listbox" aria-label="Commands" className="max-h-[min(60vh,440px)] overflow-y-auto p-1.5">
            {items.length === 0 ? <p className="px-3 py-6 text-small text-ink-3">Nothing matches. Type at least three characters to hand it off as work.</p> : null}
            {items.map((item, index) => {
              const header = item.group !== lastGroup ? item.group : null;
              lastGroup = item.group;
              return (
                <div key={item.id}>
                  {header ? <p className="px-2 pb-1 pt-2.5 text-micro uppercase tracking-[0.06em] text-ink-3">{header}</p> : null}
                  <div
                    id={`palette-${item.id}`}
                    data-index={index}
                    role="option"
                    aria-selected={index === active}
                    onMouseMove={() => setActive(index)}
                    onClick={() => void execute(item)}
                    className={cn("flex h-9 cursor-pointer items-center gap-2.5 rounded-control px-2 text-small", index === active ? "bg-surface-2 text-ink" : "text-ink-2")}
                  >
                    <span className="text-ink-3">{item.icon}</span>
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.hint ? <span className="font-mono text-[0.6875rem] text-ink-3">{item.hint}</span> : null}
                    {index === active ? <CornerDownLeft size={13} className="text-ink-3" aria-hidden /> : null}
                  </div>
                </div>
              );
            })}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
