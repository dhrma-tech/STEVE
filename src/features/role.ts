"use client";

import { useSession } from "@/lib/client/queries";

/** The signed-in person's role in this company, and what it lets them do. */
export function useRole(companyId: string) {
  const session = useSession();
  const role = session.data?.companies.find((c) => c.id === companyId)?.role ?? null;
  return { role, isAdmin: role === "owner" || role === "admin", canAct: !!role && role !== "viewer" };
}
