import { log } from "@/lib/observability/log";
import { prisma } from "@/lib/db/client";
import { charterFor } from "@/server/departments/charters";
import { fileText } from "@/lib/files/workspace";

const json = (value: unknown) => JSON.stringify(value);

// ── Org-level context loader (Business Plan + Brand Kit) ──────────────────────

export async function loadOrgContext(orgId: string): Promise<{ businessPlan: string; brandKit: string }> {
  const files = await prisma.file.findMany({
    where: {
      organizationId: orgId,
      archivedAt: null,
      name: { in: ["Business Plan.md", "Brand Kit.json"] }
    },
    select: { name: true, metadataJson: true, contentText: true },
    orderBy: { updatedAt: "desc" }
  });

  let businessPlan = "";
  let brandKit = "";
  for (const file of files) {
    const text = fileText(file) ?? "";
    if (file.name === "Business Plan.md" && !businessPlan) businessPlan = text;
    if (file.name === "Brand Kit.json" && !brandKit) brandKit = formatBrandKit(text);
  }

  return { businessPlan, brandKit };
}

function formatBrandKit(raw: string): string {
  if (!raw) return "";
  try {
    const kit = JSON.parse(raw) as {
      companyName?: string;
      theme?: string;
      visualTheme?: string;
      personality?: string;
      colorPalette?: { name?: string; primary?: string; secondary?: string; accent?: string };
      colors?: { palette?: string; primary?: string; secondary?: string; accent?: string; neutral?: string };
      typography?: { heading?: string; body?: string };
      brandStyle?: string;
    };
    const colors = kit.colors ?? (kit.colorPalette ? { ...kit.colorPalette, palette: kit.colorPalette.name } : null);
    return [
      kit.companyName  ? `Company name: ${kit.companyName}` : "",
      (kit.visualTheme ?? kit.theme) ? `Visual theme: ${kit.visualTheme ?? kit.theme}` : "",
      (kit.personality ?? kit.brandStyle) ? `Brand personality: ${kit.personality ?? kit.brandStyle}` : "",
      colors ? `Colors: primary ${colors.primary ?? ""}, secondary ${colors.secondary ?? ""}, accent ${colors.accent ?? ""}${"neutral" in colors && colors.neutral ? `, neutral ${colors.neutral}` : ""} (palette: ${colors.palette ?? ""})` : "",
      kit.typography   ? `Typography: ${kit.typography.heading ?? ""} (headings) / ${kit.typography.body ?? ""} (body)` : ""
    ].filter(Boolean).join("\n");
  } catch { return ""; }
}

// ── Prompt builder ────────────────────────────────────────────────────────────

export function buildPrompt(ctx: {
  agentName: string;
  orgName: string;
  deptName: string;
  deptSlug: string;
  deptContext: string;
  skillNames: string[];
  taskTitle: string;
  taskDescription: string | null;
  subtasks: Array<{ title: string; status: string }>;
  fileNames: string[];
  message: string | null;
  hasGithub: boolean;
  hasVercel: boolean;
  businessPlan: string;
  brandKit: string;
}): { system: string; user: string } {
  const charter = charterFor(ctx.deptSlug);
  const list = (items: string[]) => items.map((item) => `- ${item}`).join("\n");

  const sections: string[] = [
    `You are ${ctx.agentName}, the ${ctx.deptName} agent at ${ctx.orgName}. ${charter?.mission ?? `You do the ${ctx.deptName} department's work.`}`,
    [
      "## How you work",
      list([
        "Do the work with your tools instead of describing what someone should do. A person reviews what you produce.",
        `Save every deliverable as a file with write_file, under "${ctx.deptSlug}/" unless the task names another path. Write complete files, not outlines of them.`,
        "Actions that contact people, spend money, publish, delete or change production are approved by a person; the system asks for you. Prepare the exact action and say why it is needed.",
        "If only the founder can answer something, ask with ask_user rather than guessing. If another department owns part of the work, hand it over with delegate_agent or ask with ask_agent.",
        "Use what the company already knows (business plan, brand kit, memory) and record new durable facts with memory_store.",
        "Finish with a short summary: what you produced (file paths), decisions you made, and open questions.",
        ...(charter?.howToWork ?? [])
      ])
    ].join("\n")
  ];
  if (charter) {
    sections.push(`## What you deliver\n${list(charter.deliverables.map((d) => `${d.title} — ${d.path}`))}`);
    sections.push(`## Quality bar\n${list(charter.qualityBar)}`);
  }
  const integrations = [
    ctx.hasGithub ? "GitHub (repository work through branches and pull requests)" : null,
    ctx.hasVercel ? "Vercel (deployment status; deploys need approval)" : null,
    ...ctx.skillNames.filter((key) => key !== "github-repository" && key !== "vercel-preview")
  ].filter(Boolean) as string[];
  if (integrations.length) sections.push(`## Connected capabilities\n${list(integrations)}`);
  if (ctx.deptContext) sections.push(`## Department context\n${ctx.deptContext}`);
  if (ctx.businessPlan) {
    const plan = ctx.businessPlan.length > 4000 ? `${ctx.businessPlan.slice(0, 4000)}\n[truncated]` : ctx.businessPlan;
    sections.push(`## Business plan (the company's reference)\n${plan}`);
  }
  if (ctx.brandKit) sections.push(`## Brand kit\n${ctx.brandKit}`);

  const user = [
    `Task: ${ctx.taskTitle}`,
    ctx.taskDescription && ctx.taskDescription.trim() !== ctx.taskTitle.trim() ? `\n${ctx.taskDescription.trim()}` : "",
    ctx.message?.trim() && ctx.message.trim() !== ctx.taskDescription?.trim() ? `\nNote from the founder: ${ctx.message.trim()}` : "",
    ctx.subtasks.length ? `\nSubtasks:\n${ctx.subtasks.map((s) => `- [${s.status === "completed" ? "x" : " "}] ${s.title}`).join("\n")}` : "",
    ctx.fileNames.length ? `\nAttached files (read them with read_file):\n${ctx.fileNames.map((f) => `- ${f}`).join("\n")}` : ""
  ]
    .filter(Boolean)
    .join("\n");

  return { system: sections.join("\n\n"), user };
}

// ── Brand Kit extraction — runs after design agent completes brand_identity ───

export async function maybeExtractAndSaveBrandKit(
  aiOutput: string,
  orgId: string,
  sessionId: string,
  deptSlug: string,
  taskMetadataJson: string | null
): Promise<void> {
  if (deptSlug !== "design") return;

  try {
    const meta = JSON.parse(taskMetadataJson ?? "{}") as { itemKey?: string };
    if (meta.itemKey !== "brand_identity") return;
  } catch {
    return;
  }

  try {
    // Find the last occurrence of "companyName" then walk back to its opening brace
    const keyIdx = aiOutput.lastIndexOf('"companyName"');
    if (keyIdx === -1) {
      log.warn("brand kit extraction failed", { sessionId, reason: "companyName key not found" });
      return;
    }

    let braceStart = keyIdx;
    while (braceStart > 0 && aiOutput[braceStart] !== "{") braceStart--;
    if (aiOutput[braceStart] !== "{") {
      log.warn("brand kit extraction failed", { sessionId, reason: "opening brace not found" });
      return;
    }

    // Count braces to find the matching closing brace (handles nested objects)
    let depth = 0;
    let braceEnd = -1;
    for (let i = braceStart; i < aiOutput.length; i++) {
      if (aiOutput[i] === "{") depth++;
      else if (aiOutput[i] === "}") {
        depth--;
        if (depth === 0) { braceEnd = i; break; }
      }
    }
    if (braceEnd === -1) {
      log.warn("brand kit extraction failed", { sessionId, reason: "closing brace not found" });
      return;
    }

    const parsed = JSON.parse(aiOutput.slice(braceStart, braceEnd + 1)) as {
      companyName?: unknown;
      colors?: { primary?: unknown };
      typography?: { heading?: unknown };
    };

    if (
      typeof parsed.companyName !== "string" ||
      typeof parsed.colors?.primary !== "string" ||
      !parsed.colors.primary.startsWith("#") ||
      typeof parsed.typography?.heading !== "string"
    ) {
      log.warn("brand kit extraction failed", { sessionId, reason: "required fields missing or invalid" });
      return;
    }

    const content = JSON.stringify(parsed, null, 2);
    const existing = await prisma.file.findFirst({
      where: { organizationId: orgId, name: "Brand Kit.json", archivedAt: null }
    });

    if (existing) {
      await prisma.file.update({
        where: { id: existing.id },
        data: { metadataJson: json({ previewText: content, source: "agent-generated" }) }
      });
    } else {
      await prisma.file.create({
        data: {
          organizationId: orgId,
          name: "Brand Kit.json",
          mimeType: "application/json",
          sizeBytes: content.length,
          storageKey: `agent-generated:brand-kit:${orgId}`,
          visibility: "org",
          metadataJson: json({ previewText: content, source: "agent-generated" })
        }
      });
    }

    log.info("brand kit saved", { orgId, sessionId });
  } catch (err) {
    log.warn("brand kit extraction failed", { sessionId, error: err });
  }
}

