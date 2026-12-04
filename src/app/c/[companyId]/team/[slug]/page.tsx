import { DepartmentView } from "./department-view";

export const metadata = { title: "Department" };

export default async function DepartmentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <DepartmentView slug={slug} />;
}
