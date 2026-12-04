import { Cofounder } from "../cofounder";

export const metadata = { title: "Cofounder" };

export default async function ThreadPage({ params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params;
  return <Cofounder threadId={threadId} />;
}
