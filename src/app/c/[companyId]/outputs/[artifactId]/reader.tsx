"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { ArtifactDetail } from "@/contracts/domain";
import { ArtifactIcon, REVIEW } from "@/features/artifact-row";
import { Page, useCompanyId } from "@/features/page";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { ago } from "@/lib/client/format";
import { keys, useArtifact } from "@/lib/client/queries";
import { Button } from "@/ui/button";
import { Empty, ErrorNote } from "@/ui/empty";
import { Textarea } from "@/ui/field";
import { Markdown } from "@/ui/markdown";
import { Skeleton } from "@/ui/skeleton";
import { StatePill } from "@/ui/state";
import { toast } from "@/ui/toast";

const TEXT_KINDS = new Set(["document", "report", "post", "email", "record", "task", "file"]);

export function Reader({ artifactId }: { artifactId: string }) {
  const companyId = useCompanyId();
  const artifact = useArtifact(companyId, artifactId);
  const data = artifact.data;

  if (artifact.error) {
    return (
      <Page width="reading">
        {artifact.error instanceof ApiError && artifact.error.status === 404 ? <Empty title="This output does not exist here." /> : <ErrorNote message={errorMessage(artifact.error)} onRetry={() => void artifact.refetch()} />}
      </Page>
    );
  }
  const review = data ? REVIEW[data.reviewStatus] ?? REVIEW.not_required! : null;
  const external = data?.ref && /^https?:\/\//.test(data.ref) ? data.ref : null;

  return (
    <Page width="reading">
      <Link href={`/c/${companyId}/work?tab=outputs`} className="inline-flex items-center gap-1 text-small text-ink-3 hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> Work · Outputs
      </Link>
      {data && review ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-small text-ink-2">
            <ArtifactIcon kind={data.kind} size={14} />
            <span className="capitalize">{data.kind}</span>
            {data.department ? <span>· {data.department.name}</span> : null}
            {data.agent ? <span>· {data.agent.name}</span> : null}
            <span>· v{data.version}</span>
            <span>· {ago(data.updatedAt)}</span>
            <StatePill tone={review.tone} className="ml-auto">
              {review.label}
            </StatePill>
          </div>
          <h1 className="mt-3 font-display text-display-m text-ink sm:text-display-l">{data.title}</h1>
          {data.summary ? <p className="mt-3 text-[1.0625rem] leading-relaxed text-ink-2">{data.summary}</p> : null}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-small">
            {data.runId ? (
              <Link href={`/c/${companyId}/work/${data.runId}`} className="text-accent-strong hover:underline">
                The run that made it
              </Link>
            ) : null}
            {data.planId ? (
              <Link href={`/c/${companyId}/plans/${data.planId}`} className="text-accent-strong hover:underline">
                Its plan
              </Link>
            ) : null}
            {external ? (
              <a href={external} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-accent-strong hover:underline">
                Open <ExternalLink size={12} aria-hidden />
              </a>
            ) : null}
          </div>

          <ReviewBar artifact={data} companyId={companyId} />

          <article className="mt-8 border-t border-line pt-8">
            {data.content && TEXT_KINDS.has(data.kind) && (!data.mimeType || /text|markdown|json/.test(data.mimeType)) ? (
              data.mimeType?.includes("json") ? (
                <pre className="overflow-auto rounded-panel bg-surface-2 p-4 font-mono text-small text-ink">{data.content}</pre>
              ) : (
                <Markdown>{data.content}</Markdown>
              )
            ) : external ? (
              <p className="text-body text-ink-2">This output lives outside STEVE. Open it with the link above.</p>
            ) : (
              <p className="text-body text-ink-2">No preview for this kind of file{data.mimeType ? ` (${data.mimeType})` : ""}.</p>
            )}
          </article>

          {data.versions.length > 1 ? (
            <section className="mt-10 border-t border-line pt-4" aria-label="Versions">
              <h2 className="text-micro uppercase tracking-[0.06em] text-ink-3">Versions</h2>
              <ul className="mt-2 text-small text-ink-2">
                {data.versions.map((v) => (
                  <li key={v.version} className="flex justify-between border-b border-line py-1.5">
                    <span>v{v.version}</span>
                    <span>{ago(v.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="mt-6 h-64 w-full" />
        </div>
      )}
    </Page>
  );
}

function ReviewBar({ artifact, companyId }: { artifact: ArtifactDetail; companyId: string }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"idle" | "changes">("idle");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [followUp, setFollowUp] = useState<string | null>(null);

  const submit = async (decision: "accept" | "request_changes") => {
    setBusy(true);
    try {
      const result = await api.artifacts.review(companyId, artifact.id, decision === "accept" ? { decision, note: note.trim() || undefined } : { decision, note: note.trim() });
      queryClient.setQueryData(keys.artifact(companyId, artifact.id), result.artifact);
      void queryClient.invalidateQueries({ queryKey: ["artifacts", companyId] });
      void queryClient.invalidateQueries({ queryKey: keys.overview(companyId) });
      setFollowUp(result.followUpRunId);
      setMode("idle");
      setNote("");
      toast(decision === "accept" ? "Accepted." : "Sent back. The agent is revising it.");
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  if (artifact.reviewStatus !== "pending_review") {
    return (
      <div className="enter mt-6 rounded-panel border border-line bg-surface px-4 py-3 text-small text-ink-2">
        {artifact.reviewStatus === "accepted" ? "You accepted this" : artifact.reviewStatus === "changes_requested" ? "You asked for changes" : "No review needed"}
        {artifact.reviewedAt ? ` ${ago(artifact.reviewedAt)}` : ""}.
        {artifact.reviewNote ? <span className="mt-1 block text-ink">“{artifact.reviewNote}”</span> : null}
        {followUp ? (
          <Link href={`/c/${companyId}/work/${followUp}`} className="mt-1 block text-accent-strong hover:underline">
            Watch the revision
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-6 rounded-panel border border-needs/40 bg-needs-soft/30 p-4">
      {mode === "changes" ? (
        <div className="flex flex-col gap-3">
          <label htmlFor="review-note" className="text-small font-medium text-ink">
            What should change?
          </label>
          <Textarea id="review-note" autoFocus rows={4} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Be specific: what is wrong, what good looks like." />
          <div className="flex gap-2">
            <Button variant="primary" busy={busy} disabled={!note.trim()} onClick={() => submit("request_changes")}>
              Send back for revision
            </Button>
            <Button variant="ghost" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-body text-ink">Is this good enough to count as done?</p>
          <div className="flex gap-2">
            <Button onClick={() => setMode("changes")}>Request changes</Button>
            <Button variant="primary" busy={busy} onClick={() => submit("accept")}>
              Accept
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
