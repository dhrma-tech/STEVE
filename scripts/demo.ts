/**
 * `pnpm demo` — set up the demo startup (if needed) and run one goal through all eight departments, with real
 * persistence. Uses Claude when ANTHROPIC_API_KEY is set; otherwise, in development only, the scripted model
 * (DEMO_MODEL=scripted, clearly labelled in every output). Needs a database: `pnpm db:local` and `pnpm db:migrate`.
 */
import "./load-env";

if (!process.env.ANTHROPIC_API_KEY?.trim()) {
  if (process.env.NODE_ENV === "production") {
    console.error("ANTHROPIC_API_KEY is required to run the demo in production.");
    process.exit(1);
  }
  process.env.DEMO_MODEL = "scripted";
  console.log("No ANTHROPIC_API_KEY: using the scripted demo model (development only; outputs say so).\n");
}

async function main() {
  const { prisma } = await import("@/lib/db/client");
  const { seedDemoCompany, runDemoGoal, demoProof } = await import("@/server/demo");
  const log = (line: string) => console.log(`• ${line}`);
  const { orgId, userId } = await seedDemoCompany(log);
  const plan = await runDemoGoal({ orgId, userId, goal: process.argv.slice(2).join(" ") || undefined, log });

  const [artifacts, files, usage] = await Promise.all([
    prisma.artifact.findMany({ where: { organizationId: orgId, planId: plan?.id }, include: {}, orderBy: { createdAt: "asc" } }),
    prisma.file.count({ where: { organizationId: orgId, archivedAt: null, path: { not: null } } }),
    prisma.usageRecord.aggregate({ where: { organizationId: orgId, category: "tokens" }, _sum: { costCents: true } })
  ]);
  console.log(`\nPlan ${plan?.status} (${plan?.outcome ?? "-"}): ${plan?.nodes.filter((n) => n.status === "done").length}/${plan?.nodes.length} steps done.`);
  for (const node of plan?.nodes ?? []) {
    console.log(`  ${node.status.padEnd(8)} ${(node.department?.name ?? "").padEnd(12)} ${node.title}${node.reviewResult ? `  [review: ${node.reviewResult.verdict}]` : ""}`);
  }
  console.log(`\nArtifacts from this plan: ${artifacts.length}. Workspace files: ${files}. Model spend so far: ${usage._sum.costCents ?? 0}¢.`);
  const proof = plan ? await demoProof(orgId, plan.id) : null;
  if (proof) {
    console.log(`Delegations: ${proof.delegations} · consults: ${proof.consults} · approvals answered: ${proof.approvals} · sandbox actions recorded: ${proof.sandboxActions}.`);
  }
  console.log(`Company id: ${orgId}`);
  await prisma.$disconnect();
  // The demo proves the multi-agent claim or fails: every step done, real delegation and consults, an approval gate passed.
  const proved = plan?.status === "completed" && !!proof && proof.delegations > 0 && proof.consults > 0 && proof.approvals > 0;
  if (!proved) console.error("The demo did not prove delegation, a consult and an approval gate.");
  process.exit(proved ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
