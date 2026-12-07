import { redirect } from "next/navigation";

/** Plans live on Home now. */
export default async function PlansPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  redirect(`/c/${companyId}#plans`);
}
