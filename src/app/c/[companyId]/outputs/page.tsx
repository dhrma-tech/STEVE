import { redirect } from "next/navigation";

/** Outputs are a tab of Work now; filters and file links carry over. */
export default async function OutputsPage({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ companyId }, query] = await Promise.all([params, searchParams]);
  const next = new URLSearchParams({ tab: "outputs" });
  for (const [key, value] of Object.entries(query)) if (typeof value === "string") next.set(key, value);
  redirect(`/c/${companyId}/work?${next}`);
}
