/**
 * docs/API_CONTRACT.md must mention every route the app serves, so the document cannot drift from the code.
 * A route counts as mentioned when its path appears with `:param` placeholders, or, for routes listed in the compact
 * auxiliary tables, its last segments do.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const files = Object.keys(import.meta.glob("/src/app/api/**/route.ts"));
const doc = readFileSync("docs/API_CONTRACT.md", "utf8");

function documentedForms(file: string): string[] {
  const path = file.replace(/^\/src\/app/, "").replace(/\/route\.ts$/, "").replace(/\[(\w+)\]/g, ":$1");
  const segments = path.split("/").filter(Boolean);
  const forms = [path];
  // Compact tables write the tail relative to the area, e.g. "/schedules/:id" or "/files/:fileId/archive".
  for (let take = 2; take <= Math.min(4, segments.length); take++) forms.push(`/${segments.slice(-take).join("/")}`);
  return forms.map((form) => form.replace(/:\w+/g, ":"));
}

describe("API contract document", () => {
  it("mentions every route", () => {
    const normalizedDoc = doc.replace(/:\w+/g, ":");
    const missing = files.filter((file) => !documentedForms(file).some((form) => normalizedDoc.includes(form)));
    expect(missing).toEqual([]);
  });
});
