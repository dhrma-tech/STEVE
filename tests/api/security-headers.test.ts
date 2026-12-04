/** Audit F-04: every page and API response carries security headers; the one-tap approval page cannot be framed or leak its token. */
import { describe, expect, it } from "vitest";
import config from "../../next.config";

async function headersFor(path: string): Promise<Map<string, string>> {
  const rules = (await config.headers!()) as Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  const result = new Map<string, string>();
  for (const rule of rules) {
    const pattern = new RegExp(`^${rule.source.replace(/:path\*/g, ".*").replace(/:token\*/g, ".*")}$`);
    if (pattern.test(path)) for (const { key, value } of rule.headers) result.set(key.toLowerCase(), value);
  }
  return result;
}

describe("security headers", () => {
  it("forbids framing, sniffing and cross-site leaks on every page", async () => {
    const headers = await headersFor("/c/abc/inbox");
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(headers.get("content-security-policy")).toContain("object-src 'none'");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  it("sends no Referer and no cache from the one-tap approval page", async () => {
    const headers = await headersFor("/approve/some.signed.token");
    expect(headers.get("referrer-policy")).toBe("no-referrer");
    expect(headers.get("cache-control")).toBe("no-store");
    expect(headers.get("x-frame-options")).toBe("DENY");
  });

  it("never caches API responses", async () => {
    expect((await headersFor("/api/orgs/x/runs")).get("cache-control")).toBe("no-store");
  });
});
