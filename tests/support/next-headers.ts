/**
 * Stand-in for `next/headers` in tests. No imports on purpose: it is loaded from inside `vi.mock`, and importing
 * anything that itself imports `next/headers` would deadlock the mock.
 *
 *   vi.mock("next/headers", async () => (await import("../support/next-headers")).nextHeadersMock);
 */
export const cookieJar = new Map<string, string>();
export const requestState = { headers: new Headers() };

type CookieInput = string | { name: string; value: string; maxAge?: number };

export const nextHeadersMock = {
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    getAll: () => [...cookieJar.entries()].map(([name, value]) => ({ name, value })),
    has: (name: string) => cookieJar.has(name),
    set: (nameOrCookie: CookieInput, value?: string, options?: { maxAge?: number }) => {
      const cookie = typeof nameOrCookie === "string" ? { name: nameOrCookie, value: value ?? "", maxAge: options?.maxAge } : nameOrCookie;
      if (cookie.maxAge === 0 || cookie.value === "") cookieJar.delete(cookie.name);
      else cookieJar.set(cookie.name, cookie.value);
    },
    delete: (name: string) => cookieJar.delete(name)
  }),
  headers: async () => requestState.headers
};
