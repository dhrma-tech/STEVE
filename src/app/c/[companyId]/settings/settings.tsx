"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Company } from "@/contracts/domain";
import { Page, PageHeader, Section, useCompanyId } from "@/features/page";
import { useRole } from "@/features/role";
import { hardNavigate, useSignOut } from "@/features/shell/app-shell";
import { api, errorMessage } from "@/lib/client/api";
import { cents } from "@/lib/client/format";
import { keys, useCompany, usePolicy } from "@/lib/client/queries";
import { applyTheme, getTheme, type ThemeChoice } from "@/lib/client/theme";
import { Button } from "@/ui/button";
import { DialogClose, DialogContent, DialogRoot } from "@/ui/dialog";
import { ErrorNote } from "@/ui/empty";
import { Field, Input, Select, Textarea } from "@/ui/field";
import { Skeleton } from "@/ui/skeleton";
import { RiskBadge } from "@/ui/state";
import { Segmented } from "@/ui/tabs";
import { toast } from "@/ui/toast";

export function Settings() {
  const companyId = useCompanyId();
  const company = useCompany(companyId);
  const { isAdmin } = useRole(companyId);
  return (
    <Page width="reading">
      <PageHeader
        title="Settings"
        actions={
          <nav aria-label="More settings" className="flex flex-wrap gap-x-4 gap-y-1">
            <Link href={`/c/${companyId}/settings/integrations`} className="text-small font-medium text-accent-strong hover:underline">
              Integrations
            </Link>
            <Link href={`/c/${companyId}/settings/memory`} className="text-small font-medium text-accent-strong hover:underline">
              Memory
            </Link>
            <Link href={`/c/${companyId}/settings/usage`} className="text-small font-medium text-accent-strong hover:underline">
              Usage and spend
            </Link>
          </nav>
        }
      />
      {company.error ? <ErrorNote message={errorMessage(company.error)} onRetry={() => void company.refetch()} /> : null}
      {company.data ? <CompanyForm company={company.data} editable={isAdmin} /> : <Skeleton className="mt-8 h-48 w-full" />}
      <Autonomy companyId={companyId} editable={isAdmin} />
      <Account />
    </Page>
  );
}

function CompanyForm({ company, editable }: { company: Company; editable: boolean }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(company.name);
  const [description, setDescription] = useState(company.description ?? "");
  const [stage, setStage] = useState(company.stage ?? "");
  const [busy, setBusy] = useState(false);
  const dirty = name !== company.name || description !== (company.description ?? "") || stage !== (company.stage ?? "");
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const updated = await api.companies.update(company.id, { name, description: description || null, stage: (stage || null) as "idea" | null });
      queryClient.setQueryData(keys.company(company.id), updated);
      void queryClient.invalidateQueries({ queryKey: keys.session });
      void queryClient.invalidateQueries({ queryKey: keys.overview(company.id) });
      toast("Company saved.");
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Company">
      <form onSubmit={save}>
        <fieldset disabled={!editable} className="flex flex-col gap-4 py-3">
          <Field label="Name">{(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="What it does" hint="Every department reads this.">
            {(props) => <Textarea {...props} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />}
          </Field>
          <Field label="Stage">
            {(props) => (
              <Select {...props} value={stage} onChange={(e) => setStage(e.target.value)} className="sm:w-64">
                <option value="">Not set</option>
                <option value="idea">An idea</option>
                <option value="pre-launch">Building, not launched</option>
                <option value="launched">Launched</option>
                <option value="revenue">Making revenue</option>
                <option value="scaling">Scaling</option>
              </Select>
            )}
          </Field>
          {editable ? (
            <div>
              <Button type="submit" variant="primary" busy={busy} disabled={!dirty || name.trim().length < 2}>
                Save
              </Button>
            </div>
          ) : (
            <p className="text-small text-ink-3">Owners and admins change company settings.</p>
          )}
        </fieldset>
      </form>
    </Section>
  );
}

const NEVER_AUTO = new Set(["external_comms", "spend", "destructive"]);

function Autonomy({ companyId, editable }: { companyId: string; editable: boolean }) {
  const queryClient = useQueryClient();
  const policy = usePolicy(companyId);
  const [confirmPause, setConfirmPause] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [perRun, setPerRun] = useState("");
  const [daily, setDaily] = useState("");
  const org = policy.data?.org;
  useEffect(() => {
    if (!org) return;
    setPerRun(org.perRunBudgetCents != null ? String(org.perRunBudgetCents / 100) : "");
    setDaily(org.dailyBudgetCents != null ? String(org.dailyBudgetCents / 100) : "");
  }, [org]);

  const update = async (field: string, patch: Parameters<typeof api.settings.updatePolicy>[1], message = "Saved.") => {
    setBusy(field);
    try {
      await api.settings.updatePolicy(companyId, patch);
      await queryClient.invalidateQueries({ queryKey: keys.policy(companyId) });
      void queryClient.invalidateQueries({ queryKey: keys.overview(companyId) });
      toast(message);
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(null);
    }
  };
  const dollars = (value: string) => (value ? Math.round(Number(value) * 100) : null);

  if (policy.error) return <ErrorNote message={errorMessage(policy.error)} onRetry={() => void policy.refetch()} />;
  if (!policy.data || !org) return <Skeleton className="mt-10 h-64 w-full" />;
  const tools = Object.entries(policy.data.toolRisks).filter(([, risk]) => risk !== "read" && risk !== "write_internal" && risk !== "delegate").sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));

  return (
    <>
      <Section title="Agents">
        <div className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div>
            <p className="text-body font-medium text-ink">{org.agentsPaused ? "All agents are paused." : "Agents are running."}</p>
            <p className="text-small text-ink-2">{org.agentsPaused ? "Nothing new starts. Resume to let queued work continue." : "Pausing stops every run at its next step and starts nothing new."}</p>
          </div>
          {editable ? (
            org.agentsPaused ? (
              <Button variant="primary" busy={busy === "pause"} onClick={() => update("pause", { agentsPaused: false }, "Agents resumed.")}>
                Resume agents
              </Button>
            ) : (
              <Button variant="danger" onClick={() => setConfirmPause(true)}>
                Pause all agents
              </Button>
            )
          ) : null}
        </div>
        <DialogRoot open={confirmPause} onOpenChange={setConfirmPause}>
          <DialogContent title="Pause every agent?" description="Running work stops at its next step; nothing new starts until you resume. Nothing is lost.">
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">Keep running</Button>
              </DialogClose>
              <Button
                variant="danger"
                busy={busy === "pause"}
                onClick={async () => {
                  await update("pause", { agentsPaused: true }, "All agents paused.");
                  setConfirmPause(false);
                }}
              >
                Pause all agents
              </Button>
            </div>
          </DialogContent>
        </DialogRoot>
      </Section>

      <Section title="Budgets">
        <fieldset disabled={!editable} className="grid gap-4 py-3 sm:grid-cols-2">
          <Field label="Per run (USD)" hint={`A run stops at this cost. Default ${cents(policy.data.defaults.budgetCents)}.`}>
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                value={perRun}
                onChange={(e) => setPerRun(e.target.value.replace(/[^\d.]/g, ""))}
                onBlur={() => dollars(perRun) !== org.perRunBudgetCents && void update("perRun", { perRunBudgetCents: dollars(perRun) })}
              />
            )}
          </Field>
          <Field label="Per day, whole company (USD)" hint={`Work stops for the day at this spend. Default ${cents(policy.data.defaults.dailyBudgetCents)}.`}>
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                value={daily}
                onChange={(e) => setDaily(e.target.value.replace(/[^\d.]/g, ""))}
                onBlur={() => dollars(daily) !== org.dailyBudgetCents && void update("daily", { dailyBudgetCents: dollars(daily) })}
              />
            )}
          </Field>
        </fieldset>
        <p className="text-small text-ink-3">Department budgets are on each department&rsquo;s page.</p>
      </Section>

      <Section title="What asks first">
        <p className="py-3 text-small text-ink-2">Reading and internal drafting never ask. Anything that contacts people, spends money or deletes always asks. For the rest, choose.</p>
        <ul>
          {tools.map(([tool, risk]) => {
            const locked = NEVER_AUTO.has(risk);
            const auto = org.autoApprove.includes(tool);
            return (
              <li key={tool} className="flex min-h-11 flex-wrap items-center gap-3 border-b border-line py-1.5">
                <code className="min-w-0 flex-1 truncate font-mono text-small text-ink">{tool}</code>
                <RiskBadge risk={risk} />
                {locked ? (
                  <span className="w-[164px] text-right text-small text-ink-3">Always asks</span>
                ) : (
                  <Segmented
                    label={`${tool} approval`}
                    value={auto ? "auto" : "ask"}
                    onChange={(value) => {
                      if (!editable) return;
                      const next = value === "auto" ? [...org.autoApprove, tool] : org.autoApprove.filter((t) => t !== tool);
                      void update(`tool-${tool}`, { autoApprove: next });
                    }}
                    options={[
                      { value: "ask", label: "Ask me" },
                      { value: "auto", label: "Just do it" }
                    ]}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </Section>
    </>
  );
}

function Account() {
  const signOut = useSignOut();
  const [theme, setTheme] = useState<ThemeChoice>("system");
  const [busy, setBusy] = useState(false);
  useEffect(() => setTheme(getTheme()), []);
  return (
    <Section title="You">
      <div className="flex flex-col gap-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-body text-ink">Theme</span>
          <Segmented
            label="Theme"
            value={theme}
            onChange={(value) => {
              applyTheme(value);
              setTheme(value);
            }}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" }
            ]}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void signOut()}>Sign out</Button>
          <Button
            variant="ghost"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.auth.logout(true);
                hardNavigate("/sign-in");
              } catch (error) {
                toast(errorMessage(error), { tone: "error" });
                setBusy(false);
              }
            }}
          >
            Sign out everywhere
          </Button>
        </div>
      </div>
    </Section>
  );
}
