// Import first in scripts: load .env.local, then .env (the first file to set a variable wins, and a variable already
// in the environment is never overridden), so scripts see the same settings as `next dev`.
import { existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  try {
    process.loadEnvFile(file);
  } catch (error) {
    console.warn(`Could not read ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
