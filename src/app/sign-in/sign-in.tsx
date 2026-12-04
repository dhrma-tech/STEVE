"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Session } from "@/contracts/domain";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { keys, useSession } from "@/lib/client/queries";
import { safeNext } from "@/lib/client/redirect";
import { Button } from "@/ui/button";
import { Field, Input } from "@/ui/field";

const OAUTH_ERRORS: Record<string, string> = {
  github_not_configured: "GitHub sign-in is not set up on this server.",
  github_config: "GitHub sign-in is not set up on this server.",
  github_state: "GitHub sign-in expired or was started in another tab. Try again.",
  github_token: "GitHub did not confirm the sign-in. Try again.",
  github_profile: "Could not read your GitHub profile. Try again.",
  github_callback: "GitHub sign-in failed. Try again."
};

/** Where a signed-in person goes: back where they were headed, or their company, or company setup. */
export function destination(session: Session, next: string | null): string {
  const safe = safeNext(next);
  if (safe) return safe;
  const active = session.companies.find((c) => c.id === session.activeCompanyId) ?? session.companies[0];
  if (!active) return "/start";
  return active.status === "active" ? `/c/${active.id}` : `/start?company=${active.id}`;
}

export function SignIn() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const session = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const next = params.get("next");
  const oauthError = OAUTH_ERRORS[params.get("error") ?? ""] ?? null;

  useEffect(() => {
    if (session.data?.user) router.replace(destination(session.data, next));
  }, [session.data, next, router]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const result = await api.auth.guestSignIn({ displayName: name, email });
      queryClient.setQueryData(keys.session, result);
      router.replace(destination(result, next));
    } catch (err) {
      if (err instanceof ApiError && err.code === "VALIDATION_ERROR") {
        setFieldErrors(((err.details as { fieldErrors?: Record<string, string[]> })?.fieldErrors) ?? {});
      } else setError(errorMessage(err));
      setBusy(false);
    }
  };

  const data = session.data;
  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-4 py-10">
      <div className="enter w-full max-w-sm">
        <Link href="/" className="font-display text-[1.35rem] text-ink">
          STEVE
        </Link>
        <h1 className="mt-10 font-display text-display-l text-ink">Sign in</h1>
        <p className="mt-2 text-body text-ink-2">Your companies, their departments and everything waiting for you.</p>

        {session.isLoading || data?.user ? (
          <p role="status" className="mt-8 flex items-center gap-2 text-small text-ink-3">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> Checking your session…
          </p>
        ) : (
          <div className="mt-8 flex flex-col gap-6">
            {data?.githubSignInEnabled ? (
              <a href={api.auth.githubSignInUrl()} className="inline-flex h-10 items-center justify-center gap-2 rounded-control bg-ink text-body font-medium text-paper hover:opacity-90">
                Continue with GitHub
              </a>
            ) : null}
            {data?.guestSignInEnabled ? (
              <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
                {data.githubSignInEnabled ? <p className="text-micro uppercase tracking-[0.06em] text-ink-3">Or as a guest</p> : null}
                <Field label="Your name" error={fieldErrors.displayName?.[0]}>
                  {(props) => <Input {...props} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />}
                </Field>
                <Field label="Email" error={fieldErrors.email?.[0]} hint="Your guest workspace stays with this browser. No password.">
                  {(props) => <Input {...props} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}
                </Field>
                <Button type="submit" variant="primary" busy={busy}>
                  Continue
                </Button>
              </form>
            ) : null}
            {!data?.githubSignInEnabled && !data?.guestSignInEnabled ? (
              <p className="text-small text-ink-2">Sign-in is not configured on this server. Set GitHub OAuth credentials, or enable guest sign-in.</p>
            ) : null}
            {error || oauthError ? (
              <p role="alert" className="text-small text-fail">
                {error ?? oauthError}
              </p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
