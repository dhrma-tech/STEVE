/**
 * `pnpm db:seed` — the demo founder and the demo startup ("Northwind Analytics") with its business plan and all eight
 * departments, created through the same services the API uses. Runs no agent work; `pnpm demo` does that.
 */
import "../scripts/load-env";

if (!process.env.ANTHROPIC_API_KEY?.trim() && process.env.NODE_ENV !== "production") process.env.DEMO_MODEL ??= "scripted";

async function main() {
  const { prisma } = await import("@/lib/db/client");
  const { seedDemoCompany, DEMO_EMAIL } = await import("@/server/demo");
  const { orgId } = await seedDemoCompany((line) => console.log(`• ${line}`));
  console.log(`Seeded. Sign in as a guest with ${DEMO_EMAIL} to see company ${orgId}.`);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
