"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { Button } from "@/ui/button";
import { HoldButton } from "@/ui/hold-button";
import { RiskBadge } from "@/ui/state";

/** The page behind an emailed approve/deny link. Opening it changes nothing; only the button acts. */
export function OneTap({ token }: { token: string }) {
  const preview = useQuery({ queryKey: ["one-tap", token], queryFn: () => api.approvals.oneTapPreview(token), retry: false });
  const [result, setResult] = useState<"done" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const data = preview.data;
  const risky = data ? ["external_comms", "spend", "destructive"].includes(data.risk) : false;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.approvals.oneTapRedeem(token);
      setResult("done");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-4 py-10">
      <div className="enter w-full max-w-md">
        <p className="font-display text-[1.35rem] text-ink">STEVE</p>
        {preview.isLoading ? <p className="mt-10 text-small text-ink-3">Reading the link…</p> : null}
        {preview.error ? (
          <>
            <h1 className="mt-10 font-display text-display-l text-ink">{errorMessage(preview.error)}</h1>
            <p className="mt-2 text-body text-ink-2">You can still decide from the inbox.</p>
            <Link href="/sign-in" className="mt-6 inline-block text-small font-medium text-accent-strong underline">Sign in</Link>
          </>
        ) : null}
        {data ? (
          <>
            <h1 className="mt-10 font-display text-display-l text-ink">
              {result ? (data.decision === "approve" ? "Approved." : "Denied.") : data.decision === "approve" ? "Approve this action?" : "Deny this action?"}
            </h1>
            <div className="mt-6 rounded-panel border border-line bg-surface p-4">
              <div className="flex items-center gap-2">
                <RiskBadge risk={data.risk} />
              </div>
              <p className="mt-2 text-body text-ink">{data.summary}</p>
              <p className="mt-2 text-small text-ink-3">
                Asked by {data.agentName ?? "an agent"}
              </p>
            </div>
            {data.status !== "pending" && !result ? <p className="mt-4 text-small text-ink-2">This was already decided ({data.status}).</p> : null}
            {error ? <p role="alert" className="mt-4 text-small text-fail">{error}</p> : null}
            {!result && data.status === "pending" ? (
              <div className="mt-6">
                {data.decision === "approve" && risky ? (
                  <HoldButton onConfirm={confirm} disabled={busy}>Hold to approve</HoldButton>
                ) : (
                  <Button variant={data.decision === "approve" ? "primary" : "danger"} busy={busy} onClick={confirm}>
                    {data.decision === "approve" ? "Approve" : "Deny"}
                  </Button>
                )}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
