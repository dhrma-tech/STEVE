"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import type { Integration, IntegrationMode } from "@/contracts/domain";
import { Page, PageHeader, Section, useCompanyId } from "@/features/page";
import { useRole } from "@/features/role";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { ago } from "@/lib/client/format";
import { keys, useIntegrations } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { cn } from "@/ui/cn";
import { DialogClose, DialogContent, DialogRoot } from "@/ui/dialog";
import { ErrorNote } from "@/ui/empty";
import { Field, Input } from "@/ui/field";
import { Skeleton } from "@/ui/skeleton";
import { Badge, StatePill, type Tone } from "@/ui/state";
import { toast } from "@/ui/toast";

const MODE: Record<IntegrationMode, { tone: Tone; label: string; line: string }> = {
  live: { tone: "done", label: "Live", line: "Agents use the real service. Outside actions still ask you first." },
  sandbox: { tone: "wait", label: "Sandbox", line: "No credentials: actions are recorded below and nothing leaves STEVE." },
  off: { tone: "neutral", label: "Not connected", line: "No credentials: agents are told this service is not available." }
};

export function IntegrationsView() {
  const companyId = useCompanyId();
  const integrations = useIntegrations(companyId);
  const { isAdmin } = useRole(companyId);
  const data = integrations.data;
  const live = data?.integrations.filter((i) => i.mode === "live").length ?? 0;
  return (
    <Page width="reading">
      <Link href={`/c/${companyId}/settings`} className="inline-flex items-center gap-1 text-small text-ink-3 hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> Settings
      </Link>
      <PageHeader
        className="mt-3"
        title="Integrations"
        description="The outside services agents can use. Connect one with its key to make it live; until then it runs in sandbox, where every action is recorded here and nothing is sent."
      />
      {integrations.error ? (
        <div className="mt-6">
          <ErrorNote message={errorMessage(integrations.error)} onRetry={() => void integrations.refetch()} />
        </div>
      ) : null}
      {!data && !integrations.error ? <Skeleton className="mt-8 h-96 w-full" /> : null}
      {data ? (
        <>
          <p className="mt-6 text-small text-ink-2" aria-live="polite">
            {live} of {data.integrations.length} live.{" "}
            {data.sandboxEnabled ? "The rest run in sandbox." : "Sandbox mode is off on this server: services without credentials are unavailable to agents."}
            {!isAdmin ? " Owners and admins connect services." : null}
          </p>
          <Section title="Services">
            <ul>
              {data.integrations.map((integration) => (
                <IntegrationRow key={integration.provider} companyId={companyId} integration={integration} editable={isAdmin} />
              ))}
            </ul>
          </Section>
        </>
      ) : null}
    </Page>
  );
}

function IntegrationRow({ companyId, integration, editable }: { companyId: string; integration: Integration; editable: boolean }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const mode = MODE[integration.mode];
  const recorded = integration.actions.filter((a) => a.mode === "sandbox").length;
  return (
    <li className="border-b border-line">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex min-h-14 w-full items-center gap-3 py-3 text-left hover:bg-surface-2/50 focus-visible:bg-surface-2/50"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-body font-medium text-ink">{integration.label}</span>
            <Badge>{integration.category}</Badge>
          </span>
          <span className="mt-0.5 block text-small text-ink-2">{integration.description}</span>
        </span>
        {recorded ? <span className="hidden text-small text-ink-3 sm:inline">{recorded} recorded</span> : null}
        <StatePill tone={mode.tone}>{mode.label}</StatePill>
        <ChevronDown size={16} aria-hidden className={cn("shrink-0 text-ink-3 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      <div id={panelId} hidden={!open} className="pb-6">
        {open ? <IntegrationPanel companyId={companyId} integration={integration} editable={editable} /> : null}
      </div>
    </li>
  );
}

function IntegrationPanel({ companyId, integration, editable }: { companyId: string; integration: Integration; editable: boolean }) {
  const queryClient = useQueryClient();
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<Record<string, string>>(() =>
    Object.fromEntries(integration.settings.map((s) => [s.field, s.value ?? ""]))
  );
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState<"save" | "check" | "disconnect" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const stored = integration.credentials.some((c) => c.stored);

  const replace = (next: Integration) => {
    queryClient.setQueryData(keys.integrations(companyId), (old: { sandboxEnabled: boolean; integrations: Integration[] } | undefined) =>
      old ? { ...old, integrations: old.integrations.map((i) => (i.provider === next.provider ? next : i)) } : old
    );
  };
  const act = async (kind: "save" | "check" | "disconnect", run: () => Promise<Integration>, done: (next: Integration) => string) => {
    setBusy(kind);
    setErrors({});
    try {
      const next = await run();
      replace(next);
      toast(done(next), { tone: kind === "check" && next.lastCheck && !next.lastCheck.ok ? "error" : undefined });
      if (kind === "save") setCredentials({});
    } catch (error) {
      if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
        setErrors(((error.details as { fieldErrors?: Record<string, string[]> })?.fieldErrors) ?? {});
      }
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(null);
    }
  };
  const dirty = Object.values(credentials).some((v) => v.trim()) || integration.settings.some((s) => (settings[s.field] ?? "") !== (s.value ?? ""));

  return (
    <div className="flex flex-col gap-6">
      <p className="text-small text-ink-2">
        {MODE[integration.mode].line} Used by {integration.departments.join(", ")}.
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void act(
            "save",
            () => api.integrations.connect(companyId, integration.provider, { credentials, settings }),
            (next) => (next.mode === "live" ? `${integration.label} is live.` : `${integration.label} saved. Still missing a required value.`)
          );
        }}
      >
        <fieldset disabled={!editable} className="flex flex-col gap-4">
          <legend className="sr-only">{integration.label} credentials and settings</legend>
          {integration.credentials.map((credential) => (
            <Field
              key={credential.field}
              label={`${credential.label}${credential.required ? "" : " (optional)"}`}
              error={errors[credential.field]?.[0]}
              hint={credential.stored ? "Stored, encrypted. Type a new value to replace it." : credential.fromEnvironment ? "Set on the server (environment). A value here takes precedence." : "Never shown again after saving."}
            >
              {(props) => (
                <Input
                  {...props}
                  type="password"
                  autoComplete="off"
                  placeholder={credential.stored ? "••••••••" : ""}
                  value={credentials[credential.field] ?? ""}
                  onChange={(e) => setCredentials((c) => ({ ...c, [credential.field]: e.target.value }))}
                />
              )}
            </Field>
          ))}
          {integration.settings.map((setting) => (
            <Field key={setting.field} label={`${setting.label}${setting.required ? "" : " (optional)"}`} error={errors[setting.field]?.[0] ?? (setting.kind === "url" ? errors.url?.[0] : undefined)}>
              {(props) => (
                <Input
                  {...props}
                  type={setting.kind === "email" ? "email" : setting.kind === "url" ? "url" : "text"}
                  placeholder={setting.placeholder ?? ""}
                  value={settings[setting.field] ?? ""}
                  onChange={(e) => setSettings((s) => ({ ...s, [setting.field]: e.target.value }))}
                />
              )}
            </Field>
          ))}
          {editable ? (
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" busy={busy === "save"} disabled={!dirty}>
                Save
              </Button>
              <Button
                type="button"
                busy={busy === "check"}
                disabled={integration.mode !== "live"}
                onClick={() => void act("check", () => api.integrations.check(companyId, integration.provider), (next) => next.lastCheck?.message ?? "Checked.")}
              >
                Check connection
              </Button>
              {integration.oauth ? (
                <a href={api.integrations.oauthUrl(companyId, integration.provider)} className="inline-flex h-9 items-center rounded-control border border-field/60 px-3.5 text-body font-medium text-ink hover:bg-surface-2">
                  Connect with {integration.label}
                </a>
              ) : null}
              {stored ? (
                <Button type="button" variant="ghost" onClick={() => setConfirm(true)}>
                  Disconnect
                </Button>
              ) : null}
            </div>
          ) : null}
        </fieldset>
      </form>

      {integration.lastCheck ? (
        <p className={cn("text-small", integration.lastCheck.ok ? "text-done" : "text-fail")} role="status">
          Last check {ago(integration.lastCheck.at)}: {integration.lastCheck.message}
        </p>
      ) : null}

      <div>
        <h3 className="text-small font-medium text-ink">What agents did</h3>
        {integration.actions.length === 0 ? (
          <p className="mt-1 text-small text-ink-3">Nothing yet. Tools: {integration.tools.join(", ")}.</p>
        ) : (
          <ul className="mt-2">
            {integration.actions.map((action) => (
              <li key={action.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line py-2 text-small">
                <span className="min-w-0 flex-1 text-ink">{action.summary}</span>
                <StatePill tone={action.status === "recorded" ? "wait" : action.status === "failed" ? "fail" : "done"}>
                  {action.status === "recorded" ? "Sandbox: not sent" : action.status === "failed" ? "Failed" : "Done"}
                </StatePill>
                <span className="text-ink-3">{ago(action.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <DialogRoot open={confirm} onOpenChange={setConfirm}>
        <DialogContent title={`Disconnect ${integration.label}?`} description="The stored credentials and settings are deleted. Agents go back to sandbox (or lose access) at their next step.">
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost">Keep connected</Button>
            </DialogClose>
            <Button
              variant="danger"
              busy={busy === "disconnect"}
              onClick={async () => {
                await act("disconnect", () => api.integrations.disconnect(companyId, integration.provider), () => `${integration.label} disconnected.`);
                setConfirm(false);
              }}
            >
              Disconnect
            </Button>
          </div>
        </DialogContent>
      </DialogRoot>
    </div>
  );
}
