import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { databaseUrl } from "./url";

// The web server, the agent worker and live event streams share one Postgres. Each process keeps a small pool;
// PRISMA_POOL_MAX raises it for a busy worker.
//
// The client is created on first use, not at import: `next build` imports route modules to collect page data, and a
// build must not need a database (or fail because DATABASE_URL is only set at runtime).

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const poolMax = Math.floor(Number(process.env.PRISMA_POOL_MAX));
  const adapter = new PrismaPg({
    connectionString: databaseUrl(),
    max: Number.isFinite(poolMax) && poolMax > 0 ? poolMax : 10
  });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"]
  });
}

function client(): PrismaClient {
  if (!globalForPrisma.prisma) globalForPrisma.prisma = createClient();
  return globalForPrisma.prisma;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const real = client();
    const value = Reflect.get(real, property, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
  has(_target, property) {
    return Reflect.has(client(), property);
  }
});
