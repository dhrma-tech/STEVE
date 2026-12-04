"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { keys, useCompany } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { cn } from "@/ui/cn";
import { Field, Input, Select, Textarea } from "@/ui/field";

const STAGES = [
  ["idea", "An idea"],
  ["pre-launch", "Building, not launched"],
  ["launched", "Launched"],
  ["revenue", "Making revenue"],
  ["scaling", "Scaling"]
] as const;

type Stage = (typeof STAGES)[number][0];

export function Start() {
  const params = useSearchParams();
  const companyId = params.get("company");
  return companyId ? <Describe companyId={companyId} /> : <Name />;
}

function Frame({ step, children }: { step: 1 | 2; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-paper px-4 py-8 sm:py-14">
      <div className="mx-auto w-full max-w-xl">
        <div className="flex items-center justify-between">
          <Link href="/" className="font-display text-[1.35rem] text-ink">
            STEVE
          </Link>
          <p className="font-mono text-small text-ink-3" aria-label={`Step ${step} of 2`}>
            {step} / 2
          </p>
        </div>
        <div className="enter mt-12">{children}</div>
      </div>
    </div>
  );
}

function Name() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const company = await api.companies.create({ name });
      await queryClient.invalidateQueries({ queryKey: keys.session });
      router.replace(`/start?company=${company.id}`);
    } catch (err) {
      setError(err instanceof ApiError && err.code === "VALIDATION_ERROR" ? "Use 2 to 80 characters." : errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Frame step={1}>
      <h1 className="font-display text-display-l text-ink">What is the company called?</h1>
      <p className="mt-2 text-body text-ink-2">A working name is fine. You can change it later.</p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-5" noValidate>
        <Field label="Company name" error={error}>
          {(props) => <Input {...props} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Northwind Analytics" className="h-11 text-[1.0625rem]" />}
        </Field>
        <div>
          <Button type="submit" variant="primary" busy={busy} disabled={name.trim().length < 2}>
            Continue
          </Button>
        </div>
      </form>
    </Frame>
  );
}

function Describe({ companyId }: { companyId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const company = useCompany(companyId);
  const [form, setForm] = useState({ description: "", customer: "", problem: "", monetization: "", stage: "idea" as Stage });
  const [phase, setPhase] = useState<"form" | "working" | "done">("form");
  const [error, setError] = useState<string | null>(null);
  const [planSource, setPlanSource] = useState<"model" | "template" | null>(null);
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: event.target.value }));
  const tooShort = form.description.trim().length < 20;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPhase("working");
    setError(null);
    try {
      const result = await api.companies.setup(companyId, {
        description: form.description,
        customer: form.customer || undefined,
        problem: form.problem || undefined,
        monetization: form.monetization || undefined,
        stage: form.stage
      });
      setPlanSource(result.planSource);
      setPhase("done");
      await queryClient.invalidateQueries({ queryKey: keys.session });
      setTimeout(() => router.replace(`/c/${companyId}`), result.planSource === "template" ? 2600 : 900);
    } catch (err) {
      setError(errorMessage(err));
      setPhase("form");
    }
  };

  if (company.data?.status === "active" && phase === "form") {
    return (
      <Frame step={2}>
        <h1 className="font-display text-display-l text-ink">{company.data.name} is set up.</h1>
        <p className="mt-2 text-body text-ink-2">Its departments are ready. Running setup again would rewrite the business plan as a new version.</p>
        <div className="mt-8 flex gap-3">
          <Button variant="primary" onClick={() => router.push(`/c/${companyId}`)}>
            Open the workspace
          </Button>
        </div>
      </Frame>
    );
  }

  if (phase !== "form") {
    const done = phase === "done";
    return (
      <Frame step={2}>
        <h1 className="font-display text-display-l text-ink">{done ? "Your team is ready." : "Setting up the company…"}</h1>
        <ul className="mt-8 flex flex-col gap-3" aria-live="polite">
          {["Writing the business plan", "Creating eight departments and their agents", "Opening the workspace"].map((label, index) => {
            const complete = done && index < 2;
            return (
              <li key={label} className="flex items-center gap-3 text-body">
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border transition-colors duration-200", complete ? "border-done bg-done text-paper" : "border-line-strong")}>
                  {complete ? <Check size={12} aria-hidden /> : <span className={cn("h-1.5 w-1.5 rounded-full", index < 2 || done ? "live-dot bg-accent" : "bg-line-strong")} aria-hidden />}
                </span>
                <span className={complete ? "text-ink" : "text-ink-2"}>{label}</span>
              </li>
            );
          })}
        </ul>
        {planSource === "template" ? (
          <p className="mt-6 rounded-panel border border-needs/30 bg-needs-soft/60 p-3 text-small text-ink-2">
            No model is configured, so the business plan was written from your answers as a template. Add ANTHROPIC_API_KEY and run setup again for a written plan.
          </p>
        ) : null}
      </Frame>
    );
  }

  return (
    <Frame step={2}>
      <h1 className="font-display text-display-l text-ink">What does {company.data?.name ?? "the company"} do?</h1>
      <p className="mt-2 text-body text-ink-2">Every department reads this. Be specific about who it is for and what changes for them.</p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-5" noValidate>
        <Field label="In a few sentences" hint={tooShort ? `${Math.max(0, 20 - form.description.trim().length)} more characters at least.` : undefined}>
          {(props) => (
            <Textarea {...props} autoFocus rows={5} value={form.description} onChange={set("description")} placeholder="Weekly analytics briefs for small SaaS teams, written from their own product data." />
          )}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Customer (optional)">{(props) => <Input {...props} value={form.customer} onChange={set("customer")} placeholder="Ops leads at 20–200 person SaaS" />}</Field>
          <Field label="How it makes money (optional)">{(props) => <Input {...props} value={form.monetization} onChange={set("monetization")} placeholder="Monthly subscription" />}</Field>
        </div>
        <Field label="The problem (optional)">{(props) => <Input {...props} value={form.problem} onChange={set("problem")} placeholder="Dashboards nobody reads; decisions wait on manual reports" />}</Field>
        <Field label="Stage">
          {(props) => (
            <Select {...props} value={form.stage} onChange={set("stage")} className="sm:w-64">
              {STAGES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {error ? (
          <p role="alert" className="text-small text-fail">
            {error}
          </p>
        ) : null}
        <div className="flex items-center gap-4">
          <Button type="submit" variant="primary" disabled={tooShort}>
            Set up the company
          </Button>
          <span className="text-small text-ink-3">Writes a business plan and creates eight departments.</span>
        </div>
      </form>
    </Frame>
  );
}
