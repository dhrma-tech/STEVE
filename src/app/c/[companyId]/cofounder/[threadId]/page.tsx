import { redirect } from "next/navigation";

/** Cofounder is a panel on every page now; old thread links open that conversation in it, on Home. */
export default async function ThreadPage({ params }: { params: Promise<{ companyId: string; threadId: string }> }) {
  const { companyId, threadId } = await params;
  redirect(`/c/${companyId}?chat=${encodeURIComponent(threadId)}`);
}
