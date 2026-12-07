import { redirect } from "next/navigation";

/** Cofounder is a panel on every page now; old links open it on Home. */
export default async function CofounderPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  redirect(`/c/${companyId}?chat=1`);
}
