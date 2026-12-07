"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Department, DepartmentSlug } from "@/contracts/domain";
import type { UpdateDepartmentRequest } from "@/contracts/requests";
import { ArtifactRow } from "@/features/artifact-row";
import { Composer } from "@/features/composer";
import { DepartmentGlyph } from "@/features/department-glyph";
import { Page, Section, useCompanyId } from "@/features/page";
import { useRole } from "@/features/role";
import { RunRow } from "@/features/run-row";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { keys, useAgents } from "@/lib/client/queries";
import { Empty, ErrorNote } from "@/ui/empty";
import { Field, Input, Select } from "@/ui/field";
import { Skeleton } from "@/ui/skeleton";
import { RiskBadge, riskInfo } from "@/ui/state";
import { toast } from "@/ui/toast";

export function DepartmentView({ slug }: { slug: string }) {
  const companyId = useCompanyId();
  const department = useQuery({ queryKey: [...keys.departments(companyId), slug], queryFn: () => api.departments.get(companyId, slug) });
  const runs = useQuery({ queryKey: keys.runs(companyId, { department: slug, limit: 8 }), queryFn: () => api.runs.list(companyId, { department: slug as DepartmentSlug, limit: 8 }) });
  const outputs = useQuery({ queryKey: keys.artifacts(companyId, { department: slug, limit: 6 }), queryFn: () => api.artifacts.list(companyId, { department: slug as DepartmentSlug, limit: 6 }) });
  const agents = useAgents(companyId);
  const { isAdmin, canAct } = useRole(companyId);
  const data = department.data;
  const agent = agents.data?.find((a) => a.department.slug === slug && a.isDefault) ?? agents.data?.find((a) => a.department.slug === slug);

  if (department.error) {
    return (
      <Page>
        {department.error instanceof ApiError && department.error.status === 404 ? <Empty title="No such department." /> : <ErrorNote message={errorMessage(department.error)} onRetry={() => void department.refetch()} />}
      </Page>
    );
  }

  return (
    <Page>
      <Link href={`/c/${companyId}/team`} className="inline-flex items-center gap-1 text-small text-ink-3 hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> Team
      </Link>
      <header className="mt-3">
        {data ? (
          <>
            <div className="flex items-center gap-2 text-ink-2">
              <DepartmentGlyph slug={data.slug} size={18} />
              <span className="text-small">{agent ? `${agent.name}${agent.role ? `, ${agent.role}` : ""}` : "Department"}</span>
            </div>
            <h1 className="mt-1.5 font-display text-display-m text-ink sm:text-display-l">{data.name}</h1>
            <p className="mt-2 max-w-2xl text-[1.0625rem] leading-relaxed text-ink-2">{data.mission}</p>
          </>
        ) : (
          <Skeleton className="h-16 w-96" />
        )}
      </header>

      {data && canAct ? <Composer companyId={companyId} department={data.slug} className="mt-6" placeholder={`What should ${data.name} do?`} /> : null}

      <div className="grid gap-x-12 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <Section title="Recent work" action={<Link href={`/c/${companyId}/work?department=${slug}`} className="text-small text-accent-strong hover:underline">All</Link>}>
            {runs.data?.items.length ? (
              <ul>
                {runs.data.items.map((run) => (
                  <RunRow key={run.id} run={run} companyId={companyId} />
                ))}
              </ul>
            ) : (
              <p className="py-4 text-body text-ink-2">{runs.isLoading ? "Loading…" : "No work yet."}</p>
            )}
          </Section>
          <Section title="Outputs" action={<Link href={`/c/${companyId}/work?tab=outputs&view=all&department=${slug}`} className="text-small text-accent-strong hover:underline">All</Link>}>
            {outputs.data?.items.length ? (
              <ul>
                {outputs.data.items.map((artifact) => (
                  <ArtifactRow key={artifact.id} artifact={artifact} companyId={companyId} />
                ))}
              </ul>
            ) : (
              <p className="py-4 text-body text-ink-2">{outputs.isLoading ? "Loading…" : "Nothing produced yet."}</p>
            )}
          </Section>
          {data ? (
            <Section title="Charter">
              <p className="py-2 text-body text-ink-2">{data.description}</p>
              {data.deliverables.length ? (
                <>
                  <h3 className="mt-3 text-small font-medium text-ink">Delivers</h3>
                  <ul className="mt-1 list-disc pl-5 text-body text-ink-2">
                    {data.deliverables.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </Section>
          ) : null}
        </div>
        <aside className="min-w-0">
          {data ? <Settings department={data} companyId={companyId} editable={isAdmin} /> : null}
          {agent ? (
            <Section title="Tools">
              <ul className="py-2">
                {[...agent.tools]
                  .sort((a, b) => riskInfo(a.risk).label.localeCompare(riskInfo(b.risk).label))
                  .map((tool) => (
                    <li key={tool.name} className="flex items-center justify-between gap-2 border-b border-line py-1.5">
                      <code className="truncate font-mono text-small text-ink">{tool.name}</code>
                      <RiskBadge risk={tool.risk} />
                    </li>
                  ))}
              </ul>
              <p className="mt-2 text-small text-ink-3">
                Mode: {agent.permissionMode.replace(/_/g, " ")}. Tools that contact people, spend or delete always ask.
              </p>
            </Section>
          ) : null}
        </aside>
      </div>
    </Page>
  );
}

/** Settings save on change, one field at a time, and say so. */
function Settings({ department, companyId, editable }: { department: Department; companyId: string; editable: boolean }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState<string | null>(null);
  const [budget, setBudget] = useState(department.settings.dailyBudgetCents != null ? String(department.settings.dailyBudgetCents / 100) : "");
  const [turns, setTurns] = useState(department.settings.maxTurns != null ? String(department.settings.maxTurns) : "");
  useEffect(() => {
    setBudget(department.settings.dailyBudgetCents != null ? String(department.settings.dailyBudgetCents / 100) : "");
    setTurns(department.settings.maxTurns != null ? String(department.settings.maxTurns) : "");
  }, [department.settings.dailyBudgetCents, department.settings.maxTurns]);

  const save = async (field: string, patch: UpdateDepartmentRequest) => {
    setSaving(field);
    try {
      const updated = await api.departments.update(companyId, department.slug, patch);
      queryClient.setQueryData([...keys.departments(companyId), department.slug], updated);
      void queryClient.invalidateQueries({ queryKey: keys.departments(companyId), exact: true });
      toast("Saved.");
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setSaving(null);
    }
  };

  return (
    <Section title="Settings" action={saving ? <span className="text-micro text-ink-3" aria-live="polite">Saving…</span> : undefined}>
      <fieldset disabled={!editable} className="flex flex-col gap-4 py-3">
        <Field label="Model" hint="Planner for hard reasoning, worker for most work, triage for quick checks.">
          {(props) => (
            <Select {...props} value={department.settings.modelTier ?? ""} onChange={(event) => void save("modelTier", { modelTier: (event.target.value || null) as UpdateDepartmentRequest["modelTier"] })}>
              <option value="">Default</option>
              <option value="planner">Planner</option>
              <option value="worker">Worker</option>
              <option value="triage">Triage</option>
            </Select>
          )}
        </Field>
        <Field label="Effort">
          {(props) => (
            <Select {...props} value={department.settings.effort ?? ""} onChange={(event) => void save("effort", { effort: (event.target.value || null) as UpdateDepartmentRequest["effort"] })}>
              <option value="">Default</option>
              {["low", "medium", "high", "xhigh", "max"].map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Turn limit per run" hint="1 to 60. Empty uses the default.">
          {(props) => (
            <Input
              {...props}
              inputMode="numeric"
              value={turns}
              onChange={(event) => setTurns(event.target.value.replace(/\D/g, ""))}
              onBlur={() => {
                const value = turns ? Math.min(60, Math.max(1, Number(turns))) : null;
                if (value !== department.settings.maxTurns) void save("maxTurns", { maxTurns: value });
              }}
            />
          )}
        </Field>
        <Field label="Daily budget (USD)" hint="Work in this department stops for the day at this amount. Empty means the company budget only.">
          {(props) => (
            <Input
              {...props}
              inputMode="decimal"
              value={budget}
              onChange={(event) => setBudget(event.target.value.replace(/[^\d.]/g, ""))}
              onBlur={() => {
                const value = budget ? Math.round(Number(budget) * 100) : null;
                if (value !== department.settings.dailyBudgetCents && (value === null || Number.isFinite(value))) void save("dailyBudgetCents", { dailyBudgetCents: value });
              }}
            />
          )}
        </Field>
        {!editable ? <p className="text-small text-ink-3">Owners and admins change these.</p> : null}
      </fieldset>
    </Section>
  );
}
