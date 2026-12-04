"use client";

import { ExternalLink, FileText, GitPullRequest, Link2, Mail, Megaphone, Rocket, Table } from "lucide-react";
import Link from "next/link";
import type { Artifact } from "@/contracts/domain";
import { ago } from "@/lib/client/format";
import { StatePill, type Tone } from "@/ui/state";

const KIND_ICON: Record<string, typeof FileText> = { document: FileText, report: FileText, file: FileText, link: Link2, pr: GitPullRequest, deployment: Rocket, post: Megaphone, email: Mail, record: Table, task: FileText };

export const REVIEW: Record<string, { tone: Tone; label: string }> = {
  pending_review: { tone: "needs", label: "To review" },
  accepted: { tone: "done", label: "Accepted" },
  changes_requested: { tone: "wait", label: "Changes asked" },
  not_required: { tone: "neutral", label: "No review" }
};

export function ArtifactIcon({ kind, size = 15 }: { kind: string; size?: number }) {
  const Icon = KIND_ICON[kind] ?? ExternalLink;
  return <Icon size={size} aria-hidden className="text-ink-3" />;
}

export function ArtifactRow({ artifact, companyId, compact = false }: { artifact: Artifact; companyId: string; compact?: boolean }) {
  const review = REVIEW[artifact.reviewStatus] ?? REVIEW.not_required!;
  return (
    <li className="enter border-b border-line">
      <Link href={`/c/${companyId}/outputs/${artifact.id}`} className={`group grid min-h-11 grid-cols-[18px_1fr_auto] items-center gap-x-3 py-2 ${compact ? "" : "sm:grid-cols-[18px_1fr_120px_96px]"}`}>
        <ArtifactIcon kind={artifact.kind} />
        <span className="min-w-0">
          <span className="block truncate text-body text-ink group-hover:underline group-hover:underline-offset-2">{artifact.title}</span>
          <span className="block truncate text-small text-ink-3">
            {[artifact.department?.name, artifact.agent?.name, artifact.version > 1 ? `v${artifact.version}` : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        <StatePill tone={review.tone} className={compact ? "justify-self-end" : "justify-self-end sm:justify-self-start"}>
          {review.label}
        </StatePill>
        {compact ? null : <span className="hidden text-right text-small text-ink-3 sm:block">{ago(artifact.updatedAt)}</span>}
      </Link>
    </li>
  );
}
