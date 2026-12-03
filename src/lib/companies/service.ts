import { randomBytes } from "node:crypto";
import type { z } from "zod";
import { prisma } from "@/lib/db/client";
import { activateOrganization } from "@/lib/onboarding/activation";
import { completeText, modelConfigured } from "@/lib/ai/complete";
import { writeWorkspaceFile } from "@/lib/files/workspace";
import { registerArtifact } from "@/lib/artifacts/store";
import { getOrgPolicy } from "@/lib/agents/policy/store";
import { audit } from "@/lib/security/audit";
import type { Company, CompanySummary } from "@/contracts/domain";
import type { Role } from "@/contracts/common";
import type { createCompanyRequest, setupCompanyRequest, updateCompanyRequest } from "@/contracts/requests";
import { ConflictError, NotFoundError } from "@/lib/utils/error";

/** Companies (organizations): creation, the one-call setup, reads and edits. Callers check the session and role. */

const BUSINESS_PLAN_PATH = "Business Plan.md";

async function uniqueSlug(name: string): Promise<string> {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "company";
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${randomBytes(3).toString("hex")}`;
    if (!(await prisma.organization.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  return `${base}-${randomBytes(6).toString("hex")}`;
}

export function toCompanySummary(org: { id: string; name: string; slug: string; status: string }, role: string): CompanySummary {
  return { id: org.id, name: org.name, slug: org.slug, role: role as Role, status: org.status === "active" ? "active" : "onboarding" };
}

export async function getCompany(orgId: string, role: string): Promise<Company> {
  const org = await prisma.organization.findFirst({ where: { id: orgId, deletedAt: null } });
  if (!org) throw new NotFoundError("Company not found.");
  const [policy, planArtifact] = await Promise.all([
    getOrgPolicy(orgId),
    org.businessPlanFileId
      ? prisma.artifact.findFirst({ where: { organizationId: orgId, fileId: org.businessPlanFileId }, select: { id: true }, orderBy: { createdAt: "desc" } })
      : null
  ]);
  return {
    ...toCompanySummary(org, role),
    description: org.description,
    stage: org.stage,
    businessPlanArtifactId: planArtifact?.id ?? null,
    agentsPaused: policy.agentsPaused,
    createdAt: org.createdAt.toISOString()
  };
}

export async function createCompany(userId: string, body: z.infer<typeof createCompanyRequest>): Promise<Company> {
  const org = await prisma.organization.create({
    data: {
      name: body.name,
      slug: await uniqueSlug(body.name),
      description: body.description ?? null,
      status: "onboarding",
      stage: "idea",
      currentPlan: "trial",
      memberships: { create: { userId, role: "owner", acceptedAt: new Date() } }
    }
  });
  await prisma.user.update({ where: { id: userId }, data: { lastOrgSlug: org.slug, onboardingStatus: "complete" } });
  await audit({ orgId: org.id, actorUserId: userId, action: "company.created", targetType: "organization", targetId: org.id });
  return getCompany(org.id, "owner");
}

export async function updateCompany(orgId: string, userId: string, role: string, body: z.infer<typeof updateCompanyRequest>): Promise<Company> {
  await prisma.organization.update({
    where: { id: orgId },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.stage !== undefined ? { stage: body.stage } : {})
    }
  });
  await audit({ orgId, actorUserId: userId, action: "company.updated", targetType: "organization", targetId: orgId, metadata: { fields: Object.keys(body) } });
  return getCompany(orgId, role);
}

const PLAN_SYSTEM = [
  "You write a founder's first business plan: concise, specific, and honest about what is still an assumption.",
  "Write markdown with these sections: Product, Customer, Problem, Business model, Go to market, First 90 days, Risks and assumptions.",
  "Use the founder's own words where they are specific. Mark guesses as assumptions. No hype words. Under 700 words."
].join("\n");

function templatePlan(name: string, body: z.infer<typeof setupCompanyRequest>): string {
  const line = (label: string, value: string | undefined) => (value ? `\n\n## ${label}\n${value}` : "");
  return [
    `# ${name} — business plan`,
    "",
    "_Written from your answers without a model (no ANTHROPIC_API_KEY set). Ask the team to refine it once a model is configured._",
    line("Product", body.description),
    line("Customer", body.customer),
    line("Problem", body.problem),
    line("Business model", body.monetization),
    `\n\n## Stage\n${body.stage ?? "idea"}`
  ].join("");
}

/**
 * Go from a named company to a working team in one call: save the description, write the business plan (with the
 * model when one is configured), create the eight departments and their agents, and record the plan as an artifact.
 * Running it again rewrites the plan as a new version and leaves the departments as they are.
 */
export async function setupCompany(params: { orgId: string; userId: string; role: string; body: z.infer<typeof setupCompanyRequest> }) {
  const { orgId, userId, role, body } = params;
  const org = await prisma.organization.findFirst({ where: { id: orgId, deletedAt: null } });
  if (!org) throw new NotFoundError("Company not found.");

  await prisma.organization.update({ where: { id: orgId }, data: { description: body.description, ...(body.stage ? { stage: body.stage } : {}) } });

  const departments = await prisma.department.count({ where: { organizationId: orgId } });
  if (departments === 0) await activateOrganization({ organizationId: orgId, userId });

  // The plan: from the model when configured, otherwise a labelled template from the answers.
  const answers = [
    `Company: ${org.name}`,
    `What it does: ${body.description}`,
    body.customer ? `Customer: ${body.customer}` : null,
    body.problem ? `Problem: ${body.problem}` : null,
    body.monetization ? `How it makes money: ${body.monetization}` : null,
    `Stage: ${body.stage ?? org.stage ?? "idea"}`
  ]
    .filter(Boolean)
    .join("\n");
  let planText: string;
  let planSource: "model" | "template";
  if (modelConfigured()) {
    const result = await completeText({
      orgId,
      tier: "worker",
      system: `${PLAN_SYSTEM}\n\nWrite the business plan for this company.`,
      messages: [{ role: "user", content: answers }],
      usageSource: `setup:${orgId}`,
      maxTokens: 8000
    });
    planText = result.text.trim();
    planSource = "model";
  } else {
    planText = templatePlan(org.name, body);
    planSource = "template";
  }

  // Activation made a "Business Plan.md" record; give it the workspace path so the plan is a versioned file.
  const shell = await prisma.file.findFirst({ where: { organizationId: orgId, name: BUSINESS_PLAN_PATH, archivedAt: null, path: null } });
  if (shell) await prisma.file.update({ where: { id: shell.id }, data: { path: BUSINESS_PLAN_PATH } });
  const written = await writeWorkspaceFile({ orgId, path: BUSINESS_PLAN_PATH, content: planText, userId });
  await prisma.organization.update({ where: { id: orgId }, data: { businessPlanFileId: written.file.id, status: "active" } });
  await registerArtifact({
    orgId,
    kind: "document",
    title: "Business plan",
    summary: planSource === "model" ? "Written from your setup answers." : "Template from your answers (no model configured).",
    ref: BUSINESS_PLAN_PATH,
    fileId: written.file.id,
    reviewStatus: "pending_review",
    dedupeKey: `business-plan:${written.file.id}`
  });
  await audit({ orgId, actorUserId: userId, action: "company.setup", targetType: "organization", targetId: orgId, metadata: { planSource } });

  return { company: await getCompany(orgId, role), planSource };
}

/** Departments exist: setup has run. */
export async function assertCompanyReady(orgId: string) {
  const count = await prisma.department.count({ where: { organizationId: orgId } });
  if (count === 0) throw new ConflictError("Finish company setup first: POST /api/orgs/:orgId/setup.");
}
